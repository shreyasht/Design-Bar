// Codex as the AI tool: the unmodified `codex` program, signed in with your own account.
//
// `codex app-server` is the program other apps use to talk to Codex. It's started once and
// kept running, so no reply waits for a start-up or a sign-in, and it streams replies and
// takes pictures. The app never reads Codex's login: it only starts the command.
//
// Every thread is isolated: your own Codex settings, AGENTS.md, skills, MCP servers and
// tools stay out of it, it can't touch your files, and nothing lands in your Codex history.
//
// ---- Using fewer tokens ----
// OpenAI reuses what it read before only within one Codex thread. So an interview stays in
// one, and each turn sends only what's new: what was said since, and how things stand now
// (the clock, the canvas or code).

import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { buildPrompt } from "./ai-backends.mjs";
import { forSpawn, stopProgram } from "./windows.mjs";

const CODEX_BIN = process.env.CODEX_BIN || "codex";
/** The first version that can keep your own settings and tools out of a thread. */
const OLDEST = { major: 0, minor: 179 };
/** Old clocks, drawings and dropped replies pile up in a thread. After this many tokens a new one is cheaper. */
const MAX_GROWTH_TOKENS = 25_000;
const MAX_TALKS = 4;

const BASE_INSTRUCTIONS =
  "You are a text generator inside a practice app, not a coding agent. Follow the developer's instructions. " +
  'A conversation arrives in pieces. Lines that start with "User:" or "Assistant:" are what was really said and heard, ' +
  "word for word. What comes after them (such as the clock, the drawing or the code) is how things stand now and " +
  "replaces what earlier messages said about it. Reply with only the requested text, with no label in front.";
const REPLACED = "(This replaces the last message and your reply to it, which nobody heard.)";

let app = null; // a promise for the running app-server
let program = null; // its process

function connect(dir) {
  // `notify` is a program some people have Codex run after every reply.
  const start = forSpawn(CODEX_BIN, ["app-server", "-c", "notify=[]"]);
  const child = spawn(start.cmd, start.args, { cwd: dir, shell: start.shell, windowsHide: true });
  program = child;
  const state = { child, dir, waiting: new Map(), turns: new Map(), talks: [], models: [], version: "" };
  let nextId = 0;
  let stderr = "";
  let buffer = "";
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  state.notify = (method, params = {}) => send({ method, params });
  state.request = (method, params = {}) =>
    new Promise((resolve, reject) => {
      if (state.stopped) return reject(state.stopped);
      const id = (nextId += 1);
      state.waiting.set(id, { resolve, reject });
      send({ id, method, params });
    });
  const receive = (msg) => {
    if (msg.method && msg.id !== undefined) {
      // Codex asks to run something or to see more. Never needed here, so the answer is no.
      send({ id: msg.id, error: { code: -32601, message: "Not available in Solve Out Loud" } });
    } else if (msg.method) {
      state.turns.get(msg.params?.threadId)?.(msg.method, msg.params);
    } else {
      const job = state.waiting.get(msg.id);
      state.waiting.delete(msg.id);
      if (msg.error) job?.reject(new Error(`Codex reported an error: ${msg.error.message}`));
      else job?.resolve(msg.result);
    }
  };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (data) => {
    buffer += data;
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      let msg = null;
      try {
        msg = JSON.parse(line);
      } catch {
        // Not a message.
      }
      if (msg) receive(msg);
    }
  });
  child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
  child.stdin.on("error", () => {}); // it stopped; "close" says so below
  const stopped = (why) => {
    if (state.stopped) return;
    state.stopped = new Error(why);
    if (program === child) app = program = null; // the next request starts it again
    for (const job of state.waiting.values()) job.reject(state.stopped);
    for (const turn of state.turns.values()) turn("stopped", {});
    void rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}); // Windows keeps it busy for a moment
  };
  child.on("error", (err) => stopped(`Could not start "${CODEX_BIN}": ${err.message}`));
  child.on("close", (code) => stopped(`Codex stopped (exit ${code}). ${stderr.trim()}`));
  return state;
}

async function start() {
  const state = connect(await mkdtemp(path.join(os.tmpdir(), "solve-out-loud-codex-")));
  try {
    const { userAgent = "" } = await state.request("initialize", {
      clientInfo: { name: "solve-out-loud", title: "Solve Out Loud", version: "1.0.0" },
      capabilities: { experimentalApi: true, requestAttestation: false },
    });
    state.notify("initialized");
    const [, version = "", major, minor] = userAgent.match(/\/((\d+)\.(\d+)\.\S+)/) ?? [];
    state.version = version;
    if (Number(major) === OLDEST.major && Number(minor) < OLDEST.minor) {
      throw new Error(`Codex ${version} is too old: Solve Out Loud needs ${OLDEST.major}.${OLDEST.minor} or newer. Run "codex update".`);
    }
    const { account, requiresOpenaiAuth } = await state.request("account/read");
    if (requiresOpenaiAuth && !account) throw new Error('Codex isn\'t signed in. Run "codex", sign in, then try again.');
    state.models = (await state.request("model/list", { limit: 100 })).data;
    return state;
  } catch (err) {
    stopProgram(state.child);
    throw err;
  }
}

function running() {
  if (!app) {
    const starting = start();
    app = starting;
    starting.catch(() => {
      if (app === starting) app = null; // so a sign-in or an update is noticed next time
    });
  }
  return app;
}

/**
 * The model's full name. "sol" or "astra" means the newest of that family your account has,
 * the way "sonnet" and "opus" do in Claude Code; if it has none, Codex's own default.
 */
export function pickCodexModel(wanted, models) {
  if (wanted && !/^[a-z]+$/i.test(wanted)) return wanted;
  const newest = wanted && models.find((m) => m.model.endsWith(`-${wanted.toLowerCase()}`));
  return (newest || models.find((m) => m.isDefault) || models[0])?.model;
}

/** The model's full name when only this family will do. */
function onlyFamily(family, models) {
  const name = pickCodexModel(family, models);
  if (name?.endsWith(`-${family}`)) return name;
  throw new Error(`Your Codex account has no ${family[0].toUpperCase()}${family.slice(1)}, the smallest model.`);
}

/** Whether Codex can answer, for the setup and the health check. */
export async function codexStatus({ interviewer, judge, partner }) {
  try {
    const { version, models } = await running();
    let helper = "";
    try {
      helper = onlyFamily(partner, models);
    } catch {
      helper = `none, because your account has no ${partner}`;
    }
    const names = `interviewer ${pickCodexModel(interviewer, models)}, judge ${pickCodexModel(judge, models)}, AI partner ${helper}`;
    return { ok: true, detail: `Codex ${version}, signed in (${names})` };
  } catch (err) {
    return { ok: false, detail: err.message.trim() };
  }
}

/** Start Codex ahead of the first turn. */
export function prewarmCodex() {
  running().catch((err) => console.warn(`[chat] ${err.message}`));
}

export function stopCodex() {
  if (program) stopProgram(program);
  // Cleared now, so its end, a moment later, isn't taken for the end of the next one.
  app = program = null;
}

async function newTalk(state, model, system) {
  const { thread } = await state.request("thread/start", {
    model,
    cwd: state.dir,
    ephemeral: true, // not saved in your Codex history
    isolatedDynamicTools: true, // without your instructions, MCP servers or any tools
    dynamicTools: [],
    environments: [], // no files, no commands
    sandbox: "read-only",
    approvalPolicy: "never",
    config: { web_search: "disabled" },
    baseInstructions: BASE_INSTRUCTIONS,
    developerInstructions: system,
  });
  return { threadId: thread.id, model, system, sent: [], reply: "", firstRead: 0, read: 0, turn: null, stopping: false };
}

/** The thread that already holds this conversation. Only its last message may differ: you went on with your answer. */
function findTalk(talks, model, system, parts) {
  return talks.find(
    (t) =>
      t.model === model &&
      t.system === system &&
      (!t.turn || t.stopping) &&
      t.read - t.firstRead < MAX_GROWTH_TOKENS &&
      parts.length >= t.sent.length &&
      t.sent.slice(0, parts.length > t.sent.length ? undefined : -1).every((part, i) => part === parts[i]),
  );
}

/** What a thread hasn't been told yet. */
function newPieces({ sent, reply }, parts) {
  if (!sent.length) return parts;
  // You kept talking (or asked again), so the last message comes again, now complete.
  if (parts.length === sent.length) return [REPLACED, parts.at(-1)];
  const added = parts.slice(sent.length);
  // It knows its own reply, unless you cut it short.
  return added[0] === `Assistant: ${reply}` ? added.slice(1) : added;
}

/** One turn in a thread; `onDelta` receives the reply as it streams. */
async function runTurn(state, talk, input, { effort, only, onDelta, onUsage, timeoutMs, signal }) {
  let full = "";
  let usage = null;
  const asides = new Set(); // messages about its work, not part of the reply
  let ended;
  const end = new Promise((resolve) => (ended = resolve));
  state.turns.set(talk.threadId, (method, params) => {
    if (method === "item/started" && params.item.type === "agentMessage" && params.item.phase === "commentary") {
      asides.add(params.item.id);
    } else if (method === "item/agentMessage/delta" && !asides.has(params.itemId)) {
      full += params.delta;
      if (!signal?.aborted) onDelta?.(params.delta);
    } else if (method === "thread/tokenUsage/updated") {
      usage = params.tokenUsage.last;
    } else if (method === "model/rerouted" && only) {
      ended({ status: "failed", error: { message: `it switched to ${params.toModel}` } });
    } else if (method === "turn/completed") {
      ended(params.turn);
    } else if (method === "stopped") {
      ended({ status: "failed", error: state.stopped });
    }
  });
  let timer;
  try {
    const { turn } = await state.request("turn/start", { threadId: talk.threadId, input, effort, summary: "none" });
    const interrupt = () => {
      talk.stopping = true;
      state.request("turn/interrupt", { threadId: talk.threadId, turnId: turn.id }).catch(() => {});
    };
    let timedOut = false;
    timer = setTimeout(() => {
      timedOut = true;
      interrupt();
      ended({ status: "interrupted" });
    }, timeoutMs);
    if (signal?.aborted) interrupt();
    else signal?.addEventListener("abort", interrupt);
    const { status, error } = await end;
    signal?.removeEventListener("abort", interrupt);
    if (usage) {
      talk.read = usage.inputTokens;
      talk.firstRead ||= usage.inputTokens;
      onUsage?.({ input: usage.inputTokens, reused: usage.cachedInputTokens, output: usage.outputTokens });
    }
    if (timedOut) throw new Error("Codex timed out");
    if (signal?.aborted) throw new Error("Cancelled");
    if (status !== "completed") throw new Error(`Codex reported an error: ${error?.message || status}`.slice(0, 2000));
    if (!full.trim()) throw new Error("Codex returned an empty reply.");
    return full.trim();
  } finally {
    clearTimeout(timer);
    state.turns.delete(talk.threadId);
  }
}

/** Ask Codex. `onUsage` is told what the request read, reused and wrote. With `only`, no other family than `model` may answer. */
export async function askCodex(messages, { model = "", only = false, judge = false, onDelta, onUsage, picture, timeoutMs, signal } = {}) {
  const state = await running();
  const { system, prompt, parts, rest } = buildPrompt(messages);
  const name = only ? onlyFamily(model, state.models) : pickCodexModel(model, state.models);
  const drop = (talk) => {
    state.talks = state.talks.filter((t) => t !== talk);
    state.request("thread/unsubscribe", { threadId: talk.threadId }).catch(() => {});
  };

  let talk = parts && findTalk(state.talks, name, system, parts);
  if (talk?.turn) {
    await talk.turn; // a reply you talked over takes a moment to stop
    talk = findTalk(state.talks, name, system, parts);
  }
  if (!talk || talk.turn) {
    talk = await newTalk(state, name, system);
    if (parts) {
      if (state.talks.length >= MAX_TALKS) drop(state.talks.find((t) => !t.turn) ?? state.talks[0]);
      state.talks.push(talk);
    }
  }
  if (signal?.aborted) throw new Error("Cancelled");
  const input = [{ type: "text", text: parts ? [...newPieces(talk, parts), rest].join("\n\n") : prompt }];
  if (picture) input.unshift({ type: "image", url: `data:${picture.mediaType};base64,${picture.data}` });
  if (parts) talk.sent = parts;
  talk.stopping = false;

  const turn = runTurn(state, talk, input, { effort: judge ? "medium" : "low", only, onDelta, onUsage, timeoutMs, signal });
  talk.turn = turn
    .catch(() => {})
    .finally(() => (talk.turn = null));
  try {
    talk.reply = await turn;
    if (!parts) drop(talk);
    return talk.reply;
  } catch (err) {
    // After a reply you talked over the thread goes on; after anything else, a new one is safer.
    if (!parts || !signal?.aborted) drop(talk);
    throw err;
  }
}
