#!/usr/bin/env node
// Local AI server for Solve Out Loud (local mode).
//
// - Serves the built web app from ../dist.
// - POST /api/chat        -> asks your installed Claude Code (`claude -p`) or Codex (codex.mjs)
// - POST /api/transcribe  -> runs local Whisper (server/transcribe.py, faster-whisper)
// - POST /api/run         -> compiles and runs your code in a coding interview (code-runner.mjs)
// - POST /api/interview   -> an interview was opened: loads the voice, Whisper and the AI tool
// - GET  /api/interview   -> stays open while an interview runs, so they aren't stopped as idle
// - POST /api/phone       -> switches scorecards on your phone on or off (phone-review.mjs)
// - GET  /api/health      -> reports whether the AI tool and Whisper are ready
//
// It listens on 127.0.0.1 only, so nothing outside this computer can reach it.
// (Scorecards on your phone use a separate read-only server, off until you switch it on.)
// It never reads the AI tool's login or tokens: it only starts the unmodified
// `claude` or `codex` program, which signs in with your own plan by itself.
//
// Uses Node built-ins only. Run: `npm run local` (build + start) or
// `node server/local-ai-server.mjs` (start, after a build). `--check` tests setup.

import { spawn } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildPrompt, modelFor, resolveBackend } from "./ai-backends.mjs";
import { runCode, runInfo, stopRuns } from "./code-runner.mjs";
import { CONFIG_FILE, CONFIG_NAME } from "./config-file.mjs";
import { askCodex, codexStatus, prewarmCodex, stopCodex } from "./codex.mjs";
import { phoneReviewState, startPhoneReview, stopPhoneReview } from "./phone-review.mjs";
import { forSpawn, stopProgram } from "./windows.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(HERE, "..", "dist");
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 5180);
const PHONE_PORT = Number(process.env.PHONE_PORT || PORT + 1);
const IS_WIN = process.platform === "win32";
const CLAUDE_BIN = process.env.CLAUDE_BIN || "claude";
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || ""; // e.g. "sonnet", "haiku"; empty = Claude Code default
// Use the repo's .venv-whisper (made by LOCAL_SETUP.md) automatically if it exists.
const VENV_PYTHON = path.resolve(
  HERE,
  "..",
  ".venv-whisper",
  IS_WIN ? path.join("Scripts", "python.exe") : path.join("bin", "python"),
);
const PYTHON_BIN =
  process.env.WHISPER_PYTHON || (existsSync(VENV_PYTHON) ? VENV_PYTHON : IS_WIN ? "python" : "python3");
const TRANSCRIBE_SCRIPT = path.join(HERE, "transcribe.py");
const TTS_SCRIPT = path.join(HERE, "tts.py");
const TTS_PYTHON_BIN = process.env.TTS_PYTHON || PYTHON_BIN;
// Windows' Python would otherwise misread letters like é or curly quotes in what we send it.
const PYTHON_ENV = { ...process.env, PYTHONUTF8: "1" };
const TTS_TIMEOUT_MS = Number(process.env.TTS_TIMEOUT_MS || 60_000);
const CHAT_TIMEOUT_MS = Number(process.env.CHAT_TIMEOUT_MS || 300_000);
// The judge reads a whole interview and writes a long report, so it gets longer.
const JUDGE_TIMEOUT_MS = Number(process.env.JUDGE_TIMEOUT_MS || 600_000);
const TRANSCRIBE_TIMEOUT_MS = Number(process.env.TRANSCRIBE_TIMEOUT_MS || 900_000);
// With no interview running for this long, the voice, Whisper and the AI tool are stopped to free their memory.
const IDLE_MS = Number(process.env.IDLE_MS || 600_000);
const MAX_CHAT_BYTES = 20 * 1024 * 1024;
const MAX_PICTURE_CHARS = 5_000_000; // base64; far more than a canvas picture needs
const MAX_AUDIO_BYTES = 500 * 1024 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
};

// ---------- helpers ----------

/** Aborts when the browser drops the request, e.g. because you kept talking and the reply isn't needed. */
function whenGone(res) {
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  return gone.signal;
}

/** Do this when the request is dropped, also if that already happened. */
function onGone(signal, stop) {
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop);
}

function run(cmd, args, { input, cwd, timeoutMs, signal, env = process.env }) {
  return new Promise((resolve, reject) => {
    const start = forSpawn(cmd, args);
    const child = spawn(start.cmd, start.args, { cwd, env, shell: start.shell, windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      stopProgram(child);
      reject(new Error(`${cmd} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    onGone(signal, () => {
      clearTimeout(timer);
      stopProgram(child);
      reject(new Error("Cancelled"));
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`Could not start "${cmd}": ${err.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    if (input != null) child.stdin.end(input);
    else child.stdin.end();
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function send(res, status, body, type = "application/json") {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(data);
}

// Only accept requests that this app's own page sends to this server.
// Blocks other websites (and DNS-rebinding tricks) from using your Claude plan,
// reading your sessions or running code.
function isAllowed(req) {
  const host = req.headers.host || "";
  // The Vite dev server (npm run dev:local) forwards /api with its own address.
  const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`, "127.0.0.1:5173", "localhost:5173"];
  if (!hosts.includes(host)) return false;
  const { origin } = req.headers;
  const reading = req.method === "GET" || req.method === "HEAD";
  // A page can only come from the address it's talking to, so another project's page
  // on this computer is refused too. Browsers always name the page when something is
  // sent; only plain reads may come without it.
  if (origin ? origin !== `http://${host}` : !reading) return false;
  // Reads carry no Origin, but browsers say when another site makes them.
  const from = req.headers["sec-fetch-site"];
  if (from && from !== "same-origin" && from !== "none" && req.url.startsWith("/api/")) return false;
  return true;
}

// ---------- Claude Code ----------

// ---- Warm Claude Code processes ----
// Starting Claude Code takes a moment (loading, signing in), so the server keeps
// one already-started `claude -p` waiting per model. A request goes to that warm
// process and a fresh one starts in the background for the next turn. Each
// request still gets its own clean session (no context piles up between turns),
// and it's the same unmodified CLI on your own login. Its system prompt is a
// fixed one; the real instructions travel in the message.
//
// ---- Using fewer tokens ----
// Every turn sends the whole conversation again. Claude can keep what it has read for
// a while and reuse it at a twentieth of the price, as long as the next prompt starts
// word for word the same. So a prompt goes in pieces (see buildPrompt), with a mark
// (cache_control) after the last piece that will come back. Left to itself, Claude Code
// marks the very end, which is different every turn: that costs double and is never reused.
const CLAUDE_ENV = {
  ...process.env,
  DISABLE_PROMPT_CACHING: "1", // only Claude Code's own marks; ours still count
  CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1", // your personal CLAUDE.md isn't meant for the interviewer
};
/** For the AI partner: Claude Code would otherwise go on with your default model when it can't use the one asked for. */
const ONLY_THIS_MODEL = { CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK: "1" };

/** Throws unless every model that answered is of this family. `names` comes from Claude Code itself. */
function checkFamily(only, names) {
  const other = only && names.find((name) => name && !name.toLowerCase().includes(only));
  if (other) throw Object.assign(new Error(`Claude Code answered with ${other} instead`), { wrongModel: true });
}

/** An hour, because you can draw or code for a long time without saying anything. */
const KEEP_AN_HOUR = { type: "ephemeral", ttl: "1h" };
/** Five minutes (the default) cost less, and the judge's runs start together. */
const KEEP_5_MINUTES = { type: "ephemeral" };

/** The message for one request, as pieces Claude can reuse. */
function promptPieces(messages, { judge, picture }) {
  const { system, prompt, parts, rest } = buildPrompt(messages);
  const instructions = system ? `<instructions>\n${system}\n</instructions>` : "";
  const pieces = (parts ? [instructions, ...parts] : [instructions ? `${instructions}\n\n${prompt}` : prompt])
    .filter(Boolean)
    .map((text) => ({ type: "text", text: parts ? `${text}\n\n` : text }));
  // A lone question (a new problem, a curveball) isn't asked twice, except by the judge.
  if (parts || judge) pieces.at(-1).cache_control = parts ? KEEP_AN_HOUR : KEEP_5_MINUTES;
  if (parts) pieces.push({ type: "text", text: rest });
  if (picture) pieces.unshift({ type: "image", source: { type: "base64", media_type: picture.mediaType, data: picture.data } });
  return pieces;
}

// The judge is asked the same thing three times at once. Claude can only reuse a prompt
// once it has started answering it, so the others wait for the first to get that far.
const firstReads = new Map(); // the prompt -> resolves when Claude has read it

async function waitForFirstRead(key) {
  if (firstReads.has(key)) {
    await firstReads.get(key);
    return () => {};
  }
  let done;
  firstReads.set(key, new Promise((resolve) => (done = resolve)));
  return () => {
    firstReads.delete(key);
    done();
  };
}

const spent = { calls: 0, input: 0, reused: 0, output: 0 };

/** Adds up what the AI tool says a request read and wrote; shown in the terminal after each reply. */
function countTokens({ input, reused, output = 0 }) {
  spent.calls += 1;
  spent.input += input;
  spent.reused += reused;
  spent.output += output;
}

/** The same from Claude Code's own numbers, which come before the reply is written. */
function countRead(usage) {
  const reused = usage.cache_read_input_tokens || 0;
  countTokens({ input: (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + reused, reused });
}

const WARM_SYSTEM_PROMPT =
  "You are a text generator inside a practice app. Each message starts with an <instructions> block: " +
  "treat it exactly as your system prompt for that message. Then follow the rest of the message. " +
  "Reply with only the requested text.";
let warmDir = null;
const warmPool = new Map(); // model alias ("" = default) -> { child, ready, lines: [], listeners }

async function ensureWarmDir() {
  if (warmDir && existsSync(warmDir)) return warmDir;
  warmDir = await mkdtemp(path.join(os.tmpdir(), "sdai-claude-"));
  await writeFile(path.join(warmDir, "system-prompt.txt"), WARM_SYSTEM_PROMPT, "utf8");
  return warmDir;
}

function spawnWarm(model, dir, only) {
  const args = [
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--tools",
    "",
    "--max-turns",
    "1",
    "--no-session-persistence",
    "--strict-mcp-config",
    "--system-prompt-file",
    path.join(dir, "system-prompt.txt"),
  ];
  if (model) args.push("--model", model);
  const start = forSpawn(CLAUDE_BIN, args);
  const child = spawn(start.cmd, start.args, {
    cwd: dir,
    env: only ? { ...CLAUDE_ENV, ...ONLY_THIS_MODEL } : CLAUDE_ENV,
    shell: start.shell,
    windowsHide: true,
  });
  const proc = { child, model, startedAt: Date.now(), exited: false, onLine: null, stderr: "", buffer: "" };
  child.stdout.on("data", (data) => {
    proc.buffer += data;
    let nl;
    while ((nl = proc.buffer.indexOf("\n")) >= 0) {
      const line = proc.buffer.slice(0, nl).trim();
      proc.buffer = proc.buffer.slice(nl + 1);
      if (line) proc.onLine?.(line);
    }
  });
  child.stderr.on("data", (d) => (proc.stderr = (proc.stderr + d).slice(-2000)));
  child.on("error", (err) => {
    proc.exited = true;
    proc.stderr += err.message;
    proc.onExit?.();
  });
  child.on("close", () => {
    proc.exited = true;
    proc.onExit?.();
  });
  return proc;
}

async function takeWarm(model, keepNext = true, only = "") {
  const dir = await ensureWarmDir();
  const key = only ? `only ${model}` : model;
  let proc = warmPool.get(key);
  warmPool.delete(key);
  // A warm process older than 20 minutes is replaced, in case its sign-in went stale.
  if (!proc || proc.exited || Date.now() - proc.startedAt > 20 * 60_000) {
    if (proc && !proc.exited) stopProgram(proc.child);
    proc = spawnWarm(model, dir, only);
  }
  // Start the next one now, so it's ready by the next turn (the judge runs once, so it skips this).
  if (keepNext) warmPool.set(key, spawnWarm(model, dir, only));
  return proc;
}

function prewarm(model) {
  if (warmBroken) return;
  void ensureWarmDir().then((dir) => {
    const existing = warmPool.get(model);
    if (!existing || existing.exited) warmPool.set(model, spawnWarm(model, dir));
  });
}

/** Ask the kept-ready Claude Code process; `onDelta` receives the reply as it streams. */
async function askClaudeWarm(messages, { model = "", only = "", onDelta, judge = false, picture, timeoutMs = CHAT_TIMEOUT_MS, signal } = {}) {
  const content = promptPieces(messages, { judge, picture });
  const proc = await takeWarm(model || CLAUDE_MODEL, !judge, only);
  const wasRead = judge ? await waitForFirstRead(`${model} ${JSON.stringify(content)}`) : () => {};
  return new Promise((resolve, reject) => {
    let full = "";
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      wasRead();
      if (!proc.exited) stopProgram(proc.child);
      if (err) reject(err);
      else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error("Claude Code timed out")), timeoutMs);
    onGone(signal, () => finish(new Error("Cancelled")));
    if (settled) return;
    proc.onLine = (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (msg.type === "stream_event" && msg.event?.type === "message_start") {
        wasRead();
        try {
          checkFamily(only, [msg.event.message?.model]);
        } catch (err) {
          finish(err);
          return;
        }
        // Counted here, so a reply you talk over counts too.
        if (msg.event.message?.usage) countRead(msg.event.message.usage);
      } else if (msg.type === "stream_event" && msg.event?.type === "content_block_delta" && msg.event.delta?.type === "text_delta") {
        const delta = msg.event.delta.text || "";
        full += delta;
        if (delta) onDelta?.(delta);
      } else if (msg.type === "result") {
        spent.output += msg.usage?.output_tokens || 0;
        if (msg.is_error || typeof msg.result !== "string") {
          finish(new Error(`Claude Code reported an error: ${msg.result || msg.subtype || proc.stderr.trim()}`.slice(0, 2000)));
        } else {
          finish(null, msg.result || full);
        }
      }
    };
    proc.onExit = () =>
      finish(new Error(`Claude Code stopped before answering. ${proc.stderr.trim()}`.slice(0, 2000)));
    if (proc.exited) {
      proc.onExit();
      return;
    }
    proc.child.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`);
    proc.child.stdin.end();
  });
}

/** One-off `claude -p` run, used if the kept-ready process can't answer. */
async function askClaudeCold(messages, { model = "", only = "", timeoutMs = CHAT_TIMEOUT_MS, signal } = {}) {
  const { system, prompt } = buildPrompt(messages);
  // An empty temporary folder with all tools off: Claude Code only answers the prompt.
  const dir = await mkdtemp(path.join(os.tmpdir(), "solve-out-loud-claude-"));
  try {
    const args = ["-p", "--output-format", "json", "--tools", "", "--max-turns", "1", "--no-session-persistence", "--strict-mcp-config"];
    if (system) {
      const systemFile = path.join(dir, "system-prompt.txt");
      await writeFile(systemFile, system, "utf8");
      args.push("--system-prompt-file", systemFile);
    }
    if (model || CLAUDE_MODEL) args.push("--model", model || CLAUDE_MODEL);
    const { code, stdout, stderr } = await run(CLAUDE_BIN, args, {
      input: prompt,
      cwd: dir,
      timeoutMs,
      signal,
      env: only ? { ...process.env, ...ONLY_THIS_MODEL } : process.env,
    });
    let parsed;
    try {
      parsed = JSON.parse(stdout.trim().split("\n").filter(Boolean).pop() || "");
    } catch {
      throw new Error(`Claude Code returned no JSON (exit ${code}). ${stderr.trim() || stdout.trim()}`.slice(0, 2000));
    }
    if (parsed.is_error || typeof parsed.result !== "string") {
      throw new Error(`Claude Code reported an error: ${parsed.result || parsed.subtype || stderr.trim()}`.slice(0, 2000));
    }
    checkFamily(only, Object.keys(parsed.modelUsage || {}));
    return parsed.result;
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 }); // Windows keeps it busy until the tool is gone
  }
}

let warmBroken = false;

/**
 * Ask Claude Code. Streams through `onDelta` when the kept-ready process works.
 * A picture only fits that process's input; a one-off run answers from the text alone.
 */
async function askClaude(messages, { model = "", only = "", onDelta, judge = false, picture, timeoutMs, signal } = {}) {
  if (!warmBroken) {
    let streamed = false;
    try {
      return await askClaudeWarm(messages, {
        model,
        only,
        judge,
        picture,
        timeoutMs,
        signal,
        onDelta: (d) => {
          streamed = true;
          onDelta?.(d);
        },
      });
    } catch (err) {
      // If part of the reply already went out, don't answer twice. Another model would answer again, too.
      if (streamed || signal?.aborted || err.wrongModel) throw err;
      console.warn(`[chat] kept-ready Claude Code failed (${err.message}); using a one-off run`);
      if (/unknown option|unrecognized|invalid.*(input-format|output-format)/i.test(err.message)) {
        // This Claude Code can't be kept ready; stop trying and clear the pool.
        warmBroken = true;
        for (const proc of warmPool.values()) stopProgram(proc.child);
        warmPool.clear();
      }
    }
  }
  const reply = await askClaudeCold(messages, { model, only, timeoutMs, signal });
  onDelta?.(reply);
  return reply;
}

/** Ask whichever AI backend is configured. `role` picks the default model. */
async function askAI(messages, { role = "interviewer", model: requested = "", onDelta, picture, signal } = {}) {
  const model = modelFor(BACKEND, role, requested);
  const judge = role === "judge";
  // The AI partner's model is the smallest there is; if that can't answer, nothing bigger does.
  const only = role === "partner" ? model : "";
  const options = { model, only, onDelta, judge, picture, timeoutMs: judge ? JUDGE_TIMEOUT_MS : CHAT_TIMEOUT_MS, signal };
  try {
    const content =
      BACKEND.name === "codex" ? await askCodex(messages, { ...options, onUsage: countTokens }) : await askClaude(messages, options);
    return { model, content };
  } catch (err) {
    if (!only || signal?.aborted) throw err;
    throw new Error(`Your AI partner only runs on ${only[0].toUpperCase()}${only.slice(1)}, the smallest ${BACKEND.label} model, and that didn't work: ${err.message}`);
  }
}

/** A picture sent with a prompt: one PNG or JPEG as base64. */
function isPicture(p) {
  return (
    Boolean(p) &&
    ["image/png", "image/jpeg"].includes(p.mediaType) &&
    typeof p.data === "string" &&
    p.data.length <= MAX_PICTURE_CHARS &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(p.data)
  );
}

// ---------- Whisper ----------

function extensionFor(mime) {
  if (mime.includes("webm")) return ".webm";
  if (mime.includes("ogg")) return ".ogg";
  if (mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")) return ".m4a";
  if (mime.includes("wav")) return ".wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return ".mp3";
  return ".webm";
}

// A long-running Whisper process keeps the model loaded, so short voice turns
// in hands-free mode come back in about a second instead of reloading each time.
let worker = null;

/** Give a worker its next job. One at a time, so a job nobody waits for any more can be skipped. */
function sendNext(state) {
  if (state.active) return;
  let job = state.queue.shift();
  while (job?.signal?.aborted) {
    clearTimeout(job.timer);
    job.reject(new Error("Cancelled"));
    job = state.queue.shift();
  }
  if (!job) return;
  state.active = job;
  state.child.stdin.write(`${JSON.stringify(job.request)}\n`);
}

/** The worker answered its current job. */
function finishJob(state) {
  const job = state.active;
  state.active = null;
  if (job) clearTimeout(job.timer);
  sendNext(state);
  return job;
}

/** The worker stopped: every job it still had fails. */
function dropJobs(state, err) {
  for (const job of [state.active, ...state.queue.splice(0)]) {
    if (!job) continue;
    clearTimeout(job.timer);
    job.reject(err);
  }
  state.active = null;
}

function startWorker() {
  // Python is a real program (not a .cmd), so no shell is needed, even on Windows.
  const child = spawn(PYTHON_BIN, [TRANSCRIBE_SCRIPT, "--serve"], { windowsHide: true, env: PYTHON_ENV });
  const state = { child, ready: false, queue: [], active: null, buffer: "", failed: false };
  child.stdout.on("data", (data) => {
    state.buffer += data;
    let nl;
    while ((nl = state.buffer.indexOf("\n")) >= 0) {
      const line = state.buffer.slice(0, nl).trim();
      state.buffer = state.buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.ready) {
        state.ready = true;
        continue;
      }
      const job = finishJob(state);
      if (!job) continue;
      if (msg.error) job.reject(new Error(`Whisper failed: ${msg.error}`));
      else job.resolve(Array.isArray(msg.segments) ? msg.segments : []);
    }
  });
  child.stderr.on("data", () => {}); // model download progress etc.
  const fail = (err) => {
    state.failed = true;
    dropJobs(state, err);
    if (worker === state) worker = null;
  };
  child.on("error", (err) => fail(new Error(`Could not start Whisper: ${err.message}`)));
  child.on("close", (code) => fail(new Error(`Whisper worker stopped (exit ${code})`)));
  return state;
}

function transcribeWithWorker(file, quick, signal) {
  if (!worker || worker.failed) worker = startWorker();
  const state = worker;
  return new Promise((resolve, reject) => {
    // Short voice turns use a faster search (beam 1); full recordings keep the default.
    const job = { resolve, reject, signal, timer: null, request: { path: file, quick: Boolean(quick) } };
    job.timer = setTimeout(() => {
      reject(new Error("Whisper timed out"));
      state.child.kill();
    }, TRANSCRIBE_TIMEOUT_MS);
    state.queue.push(job);
    sendNext(state);
  });
}

async function transcribeOnce(file, dir) {
  const { code, stdout, stderr } = await run(PYTHON_BIN, [TRANSCRIBE_SCRIPT, file], {
    cwd: dir,
    timeoutMs: TRANSCRIBE_TIMEOUT_MS,
  });
  if (code !== 0) {
    throw new Error(`Whisper failed (exit ${code}): ${stderr.trim().slice(-2000)}`);
  }
  const segments = JSON.parse(stdout.trim().split("\n").filter(Boolean).pop() || "[]");
  return Array.isArray(segments) ? segments : [];
}

async function transcribe(audio, mime, quick = false, signal = undefined) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "sdai-whisper-"));
  try {
    const file = path.join(dir, `audio${extensionFor(mime)}`);
    await writeFile(file, audio);
    try {
      return await transcribeWithWorker(file, quick, signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      console.warn(`[transcribe] worker failed (${err.message}); trying a one-off run`);
      return await transcribeOnce(file, dir);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------- Kokoro voice ----------
// A long-running Kokoro process (server/tts.py --serve) turns interviewer
// replies into natural speech. It downloads its model on first start.
let ttsWorker = null;

function startTtsWorker() {
  const child = spawn(TTS_PYTHON_BIN, [TTS_SCRIPT, "--serve"], { windowsHide: true, env: PYTHON_ENV });
  const state = { child, ready: false, voices: [], queue: [], active: null, buffer: "", failed: false, error: "" };
  state.readyPromise = new Promise((resolve) => (state.resolveReady = resolve));
  child.stdout.on("data", (data) => {
    state.buffer += data;
    let nl;
    while ((nl = state.buffer.indexOf("\n")) >= 0) {
      const line = state.buffer.slice(0, nl).trim();
      state.buffer = state.buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.ready) {
        state.ready = true;
        state.voices = Array.isArray(msg.voices) ? msg.voices : [];
        state.resolveReady(true);
        console.log(`[voice] Kokoro ready (${state.voices.length} voices)`);
        continue;
      }
      const job = finishJob(state);
      if (!job) continue;
      if (msg.error) job.reject(new Error(`Kokoro failed: ${msg.error}`));
      else job.resolve();
    }
  });
  child.stderr.on("data", (d) => {
    const text = String(d).trim();
    if (text) {
      state.error = text.slice(-500);
      if (text.includes("Downloading")) console.log(`[voice] ${text}`);
    }
  });
  const fail = () => {
    state.failed = true;
    state.resolveReady(false);
    dropJobs(state, new Error(`Kokoro isn't available: ${state.error || "worker stopped"}`));
    if (ttsWorker === state) ttsWorker = null;
  };
  child.on("error", (err) => {
    state.error = err.message;
    fail();
  });
  child.on("close", fail);
  return state;
}

async function synthesize(text, voice, speed, signal) {
  if (!ttsWorker || ttsWorker.failed) ttsWorker = startTtsWorker();
  const state = ttsWorker;
  const ok = await state.readyPromise;
  if (!ok) throw Object.assign(new Error(`Kokoro isn't available: ${state.error}`), { status: 503 });
  const dir = await mkdtemp(path.join(os.tmpdir(), "sdai-tts-"));
  const out = path.join(dir, "speech.wav");
  try {
    await new Promise((resolve, reject) => {
      const job = { resolve, reject, signal, timer: null, request: { text, voice, speed, out } };
      job.timer = setTimeout(() => reject(new Error("Kokoro timed out")), TTS_TIMEOUT_MS);
      state.queue.push(job);
      sendNext(state);
    });
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------- freeing memory between interviews ----------
// The voice, Whisper and the waiting AI tool hold several hundred MB. They stay while an
// interview runs, however quiet it gets, and stop once nothing has needed them for a while.
let inUse = 0; // requests that need them, and interviews that are running
let idleTimer = null;

/** Start whatever an interview needs and isn't running. */
function loadForInterview() {
  if (!worker || worker.failed) worker = startWorker();
  if (!ttsWorker || ttsWorker.failed) ttsWorker = startTtsWorker();
  if (BACKEND.name === "codex") prewarmCodex();
  else prewarm(BACKEND.defaults.interviewer);
}

function stopLoaded() {
  worker?.child.kill();
  ttsWorker?.child.kill();
  worker = null;
  ttsWorker = null;
  for (const proc of warmPool.values()) stopProgram(proc.child);
  warmPool.clear();
  stopCodex();
}

function stopWhenIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    // Still loading: the first time that includes a long download, which would start over.
    if ((worker && !worker.ready) || (ttsWorker && !ttsWorker.ready)) return stopWhenIdle();
    stopLoaded();
    console.log("[memory] no interview for a while, so the voice, Whisper and the AI tool are stopped until the next one");
  }, IDLE_MS);
  idleTimer.unref();
}

/** Nothing counts as idle until this request is over. */
function keepLoaded(res) {
  inUse += 1;
  clearTimeout(idleTimer);
  res.on("close", () => {
    inUse -= 1;
    if (!inUse) stopWhenIdle();
  });
}

// ---------- disk backup (~/SolveOutLoud) ----------
// Every canvas, chat, recording, audio file and scorecard is mirrored here as
// plain files, so nothing is lost if the browser's storage is cleared.

const HOME = os.homedir();

// Optional personal settings that stay out of git (solve-out-loud.config.json in
// the repo folder, see solve-out-loud.config.example.json). Its "settings" become
// the app's defaults, e.g. your scorecard repo or app name.
async function readLocalConfig() {
  if (!existsSync(CONFIG_FILE)) return {};
  try {
    const parsed = JSON.parse(await readFile(CONFIG_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    console.warn(`[config] Couldn't read ${CONFIG_FILE}: ${err.message}`);
    return {};
  }
}
// The app used to be called Design Bar. A backup folder from then stays in use, so nothing in it goes missing.
const NEW_BACKUP_DIR = path.join(HOME, "SolveOutLoud");
const OLD_BACKUP_DIR = path.join(HOME, "DesignBar");
const DEFAULT_BACKUP_DIR = existsSync(OLD_BACKUP_DIR) ? OLD_BACKUP_DIR : NEW_BACKUP_DIR;

// The AI backend (Claude Code or Codex), from the config file.
let BACKEND;
try {
  BACKEND = resolveBackend(await readLocalConfig(), process.env);
} catch (err) {
  console.error(`[config] ${err.message}`);
  process.exit(1);
}

/** `"allowCodeRunning": false` in the config file turns running off for good, whatever the page asks. */
const codeRunningOff = (config) => config.allowCodeRunning === false;

function expandHome(p) {
  if (!p) return "";
  if (p === "~") return HOME;
  if (p.startsWith("~/") || p.startsWith("~\\")) return path.join(HOME, p.slice(2));
  return p;
}

/** A folder the user chose, which must be inside their home folder (never the home folder itself). */
function safeUserDir(raw, fallback) {
  const dir = path.resolve(expandHome(String(raw || "").trim()) || fallback);
  if (!path.isAbsolute(dir) || dir === HOME || !dir.startsWith(HOME + path.sep)) {
    throw Object.assign(new Error("The folder must be inside your home folder."), { status: 400 });
  }
  return dir;
}

/** The backup folder: the one chosen in Settings, or the default (which may still be the old one). */
function backupDir(raw) {
  const dir = safeUserDir(raw, DEFAULT_BACKUP_DIR);
  return dir === NEW_BACKUP_DIR ? DEFAULT_BACKUP_DIR : dir;
}

/** A file path inside `root`, from simple segments only (no "..", no absolute paths). */
function safeChild(root, rel) {
  const parts = String(rel || "").split("/").filter(Boolean);
  if (!parts.length || parts.some((p) => p === "." || p === ".." || !/^[A-Za-z0-9._ -]+$/.test(p))) {
    throw Object.assign(new Error("Invalid file path."), { status: 400 });
  }
  const full = path.resolve(root, ...parts);
  if (!full.startsWith(root + path.sep)) {
    throw Object.assign(new Error("Path is outside the folder."), { status: 400 });
  }
  return full;
}

async function writeFileSafely(full, data) {
  await mkdir(path.dirname(full), { recursive: true });
  const tmp = `${full}.tmp-${process.pid}`;
  await writeFile(tmp, data);
  await rename(tmp, full);
}

/** Move a file or folder into <dir>/_deleted instead of deleting it. */
async function trashInBackup(dir, rel) {
  const full = safeChild(dir, rel);
  if (!existsSync(full)) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(dir, "_deleted", `${stamp}--${rel.split("/").filter(Boolean).join("--")}`);
  await mkdir(path.dirname(target), { recursive: true });
  await rename(full, target);
}

async function listBackup(dir) {
  const sessionsDir = path.join(dir, "sessions");
  const result = { dir, index: null, canvases: [] };
  const indexFile = path.join(dir, "index.json");
  if (existsSync(indexFile)) {
    try {
      result.index = JSON.parse(await readFile(indexFile, "utf8"));
    } catch {
      result.index = null;
    }
  }
  if (!existsSync(sessionsDir)) return result;
  for (const entry of await readdir(sessionsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = path.join(sessionsDir, entry.name);
    const item = { id: entry.name, meta: null, hasCanvas: false, hasChat: false, recordings: [] };
    try {
      item.meta = JSON.parse(await readFile(path.join(folder, "meta.json"), "utf8"));
    } catch {
      continue; // not a canvas folder
    }
    item.hasCanvas = existsSync(path.join(folder, "canvas.excalidraw"));
    item.hasChat = existsSync(path.join(folder, "chat.json"));
    const recDir = path.join(folder, "recordings");
    if (existsSync(recDir)) {
      const files = await readdir(recDir);
      for (const f of files) {
        const m = f.match(/^(.+)\.session\.json$/);
        if (!m) continue;
        item.recordings.push({
          sessionId: m[1],
          hasAudio: files.includes(`${m[1]}.audio`),
          hasJudge: files.includes(`${m[1]}.judge.json`),
        });
      }
    }
    result.canvases.push(item);
  }
  return result;
}

// ---------- scorecards pushed to a git repo ----------
// Writes <folder>/<date>-<name>.md in a local clone you choose in Settings,
// then commits and pushes with your own git. Never force-pushes; only touches
// files in that folder. Failed pushes are retried later.

const pendingPushes = new Map(); // repoDir -> last error
let pushTimer = null;

async function git(repoDir, args, timeoutMs = 120_000) {
  // git is a real program, so no shell; arguments are fixed or validated paths.
  return new Promise((resolve) => {
    const child = spawn("git", args, { cwd: repoDir, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    let out = "";
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, out: err.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out: out.trim() });
    });
  });
}

async function pushRepo(repoDir) {
  const result = await git(repoDir, ["push"]);
  if (result.code === 0) {
    pendingPushes.delete(repoDir);
    return { pushed: true };
  }
  // A rejected push usually means the remote moved on: rebase our commits on top and try once more.
  if (/rejected|fetch first|non-fast-forward/i.test(result.out)) {
    const pull = await git(repoDir, ["pull", "--rebase", "--autostash"]);
    if (pull.code === 0) {
      const again = await git(repoDir, ["push"]);
      if (again.code === 0) {
        pendingPushes.delete(repoDir);
        return { pushed: true };
      }
      pendingPushes.set(repoDir, again.out);
      schedulePushRetry();
      return { pushed: false, error: again.out.slice(-400) };
    }
    await git(repoDir, ["rebase", "--abort"]);
  }
  pendingPushes.set(repoDir, result.out);
  schedulePushRetry();
  return { pushed: false, error: result.out.slice(-400) };
}

function schedulePushRetry() {
  if (pushTimer) return;
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    for (const repoDir of [...pendingPushes.keys()]) {
      const r = await pushRepo(repoDir);
      console.log(r.pushed ? `[feedback] pushed ${repoDir} on retry` : `[feedback] push still failing for ${repoDir}`);
    }
  }, 5 * 60_000);
}

async function saveScorecard(body) {
  if (!String(body.repoPath || "").trim()) {
    throw Object.assign(new Error("Choose the scorecard repo folder in Settings first."), { status: 400 });
  }
  const repoDir = safeUserDir(body.repoPath, HOME);
  if (!existsSync(path.join(repoDir, ".git"))) {
    throw Object.assign(new Error(`No git clone found at ${repoDir}. Clone the repo there (see LOCAL_SETUP.md) or change the folder in Settings.`), { status: 404 });
  }
  const folder = String(body.folder || "interview-feedback");
  const fileName = String(body.fileName || "");
  if (!/^[A-Za-z0-9._-]+\.md$/.test(fileName)) {
    throw Object.assign(new Error("Invalid scorecard file name."), { status: 400 });
  }
  const full = safeChild(repoDir, `${folder}/${fileName}`);
  const rel = path.relative(repoDir, full).split(path.sep).join("/");
  await writeFileSafely(full, String(body.markdown || ""));
  const add = await git(repoDir, ["add", "--", rel]);
  if (add.code !== 0) return { written: true, committed: false, pushed: false, error: add.out.slice(-400), file: full };
  // Commit only this file, so nothing else staged in the repo is swept in.
  const message = String(body.message || `Interview feedback: ${fileName}`).replace(/[\r\n]+/g, " ").slice(0, 200);
  const commit = await git(repoDir, ["commit", "-m", message, "--", rel]);
  if (commit.code !== 0 && !/nothing to commit|no changes added/i.test(commit.out)) {
    return { written: true, committed: false, pushed: false, error: commit.out.slice(-400), file: full };
  }
  const push = await pushRepo(repoDir);
  return { written: true, committed: commit.code === 0, file: full, ...push };
}

// ---------- health ----------

async function claudeStatus() {
  try {
    const { code, stdout, stderr } = await run(CLAUDE_BIN, ["--version"], { timeoutMs: 30_000 });
    return { ok: code === 0, detail: `Claude Code: ${(stdout || stderr).trim().split("\n")[0] || `exit ${code}`}` };
  } catch (err) {
    return { ok: false, detail: `Claude Code (${CLAUDE_BIN}) wasn't found: ${err.message}` };
  }
}

async function health() {
  const result = {
    ai: { ok: false },
    whisper: { ok: false },
    voice: { ok: false },
    backup: { ok: false },
    feedbackRepo: { ok: false },
    app: { ok: existsSync(path.join(DIST, "index.html")) },
  };
  try {
    await mkdir(DEFAULT_BACKUP_DIR, { recursive: true });
    result.backup = { ok: true, detail: `Sessions are backed up to ${DEFAULT_BACKUP_DIR}` };
  } catch (err) {
    result.backup = { ok: false, detail: err.message };
  }
  const config = await readLocalConfig();
  const configuredRepo = process.env.FEEDBACK_REPO || config.settings?.feedbackRepoPath || "";
  const repoDir = expandHome(configuredRepo);
  if (!configuredRepo) {
    result.feedbackRepo = { ok: true, detail: "Scorecards to a git repo aren't set up (optional, see LOCAL_SETUP.md)." };
  } else if (!existsSync(path.join(repoDir, ".git"))) {
    result.feedbackRepo = { ok: false, detail: `No clone at ${repoDir}. See LOCAL_SETUP.md step 5.` };
  } else {
    const dry = await git(repoDir, ["push", "--dry-run"], 60_000);
    result.feedbackRepo = {
      ok: dry.code === 0,
      detail: dry.code === 0 ? `git push works for ${repoDir}` : `git push failed in ${repoDir}: ${dry.out.slice(-300)}`,
    };
  }
  result.codeRunning = codeRunningOff(config)
    ? { ok: true, detail: `Running code is turned off in ${CONFIG_NAME}.` }
    : runInfo(true).languages.java;
  result.ai = {
    backend: BACKEND.name,
    label: BACKEND.label,
    models: BACKEND.defaults,
    ...(BACKEND.name === "codex" ? await codexStatus(BACKEND.defaults) : await claudeStatus()),
  };
  try {
    const { code, stdout, stderr } = await run(PYTHON_BIN, [TRANSCRIBE_SCRIPT, "--check"], {
      timeoutMs: 60_000,
    });
    result.whisper = { ok: code === 0, detail: (stdout || stderr).trim().slice(-500) };
  } catch (err) {
    result.whisper = { ok: false, detail: err.message };
  }
  try {
    // --check also downloads the Kokoro model the first time (about 355 MB).
    const { code, stdout, stderr } = await run(TTS_PYTHON_BIN, [TTS_SCRIPT, "--check"], {
      timeoutMs: 1_800_000,
    });
    result.voice = { ok: code === 0, detail: (stdout || stderr).trim().slice(-500) };
  } catch (err) {
    result.voice = { ok: false, detail: err.message };
  }
  return result;
}

// ---------- static files ----------

function serveStatic(req, res) {
  if (!existsSync(DIST)) {
    send(res, 503, "The app isn't built yet. Run: npm run local", "text/plain; charset=utf-8");
    return;
  }
  const urlPath = decodeURIComponent(new URL(req.url, `http://${HOST}`).pathname);
  let file = path.resolve(DIST, `.${urlPath}`);
  // Never serve anything outside dist/.
  if (file !== DIST && !file.startsWith(DIST + path.sep)) {
    send(res, 403, "Forbidden", "text/plain");
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = path.join(DIST, "index.html"); // single-page app fallback
  }
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
  });
  createReadStream(file).pipe(res);
}

// ---------- server ----------

const server = http.createServer(async (req, res) => {
  try {
    if (!isAllowed(req)) {
      send(res, 403, { error: "Requests are only accepted from this app on this computer." });
      return;
    }
    const url = new URL(req.url, `http://${HOST}`);
    if (/^\/api\/(interview|chat|transcribe|tts)(\/|$)/.test(url.pathname)) keepLoaded(res);

    if (url.pathname === "/api/interview" && req.method === "POST") {
      loadForInterview();
      send(res, 200, { ok: true });
      return;
    }
    if (url.pathname === "/api/interview" && req.method === "GET") {
      loadForInterview();
      // Never finished from here: the page closes it when the interview stops.
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      res.write(": running\n\n");
      return;
    }

    if (url.pathname === "/api/config" && req.method === "GET") {
      const config = await readLocalConfig();
      const settings = config.settings && typeof config.settings === "object" ? config.settings : {};
      // Show the folder that's really in use.
      const old = DEFAULT_BACKUP_DIR === OLD_BACKUP_DIR ? { backupDir: "~/DesignBar" } : {};
      send(res, 200, { settings: { ...old, ...settings } });
      return;
    }

    if (url.pathname === "/api/ai" && req.method === "GET") {
      send(res, 200, { backend: BACKEND.name, label: BACKEND.label, models: BACKEND.defaults });
      return;
    }

    if (url.pathname === "/api/health" && req.method === "GET") {
      send(res, 200, await health());
      return;
    }

    if (url.pathname.startsWith("/api/backup/")) {
      const dir = backupDir(url.searchParams.get("dir"));
      if (url.pathname === "/api/backup/info" && req.method === "GET") {
        send(res, 200, { dir, exists: existsSync(dir) });
        return;
      }
      if (url.pathname === "/api/backup/list" && req.method === "GET") {
        send(res, 200, await listBackup(dir));
        return;
      }
      if (url.pathname === "/api/backup/file" && req.method === "GET") {
        const full = safeChild(dir, url.searchParams.get("path"));
        if (!existsSync(full) || !(await stat(full)).isFile()) {
          send(res, 404, { error: "Not found" });
          return;
        }
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" });
        createReadStream(full).pipe(res);
        return;
      }
      if (url.pathname === "/api/backup/write" && req.method === "PUT") {
        const full = safeChild(dir, url.searchParams.get("path"));
        await writeFileSafely(full, await readBody(req, MAX_AUDIO_BYTES));
        send(res, 200, { ok: true });
        return;
      }
      if (url.pathname === "/api/backup/trash" && req.method === "POST") {
        await trashInBackup(dir, String(url.searchParams.get("path") || ""));
        send(res, 200, { ok: true });
        return;
      }
      send(res, 404, { error: "Not found" });
      return;
    }

    if (url.pathname === "/api/phone" && req.method === "GET") {
      send(res, 200, phoneReviewState());
      return;
    }
    if (url.pathname === "/api/phone" && req.method === "POST") {
      const body = JSON.parse((await readBody(req, 4096)).toString("utf8"));
      if (body.on === true) {
        await startPhoneReview({ dir: backupDir(body.dir), dist: DIST, port: PHONE_PORT });
        console.log(`[phone] scorecards can be read at ${phoneReviewState().url} with the code shown in the app`);
      } else {
        stopPhoneReview();
      }
      send(res, 200, phoneReviewState());
      return;
    }

    if (url.pathname === "/api/feedback" && req.method === "POST") {
      if (!(req.headers["content-type"] || "").includes("application/json")) {
        send(res, 415, { error: "Expected JSON" });
        return;
      }
      const body = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString("utf8"));
      const result = await saveScorecard(body);
      console.log(
        `[feedback] ${result.file}: ${result.pushed ? "pushed" : `not pushed yet (${(result.error || "").split("\n").pop()})`}`,
      );
      send(res, 200, result);
      return;
    }

    if (url.pathname === "/api/tts/voices" && req.method === "GET") {
      if (!ttsWorker || ttsWorker.failed) ttsWorker = startTtsWorker();
      const ok = await ttsWorker.readyPromise;
      send(res, ok ? 200 : 503, ok ? { voices: ttsWorker.voices } : { error: ttsWorker.error || "Kokoro isn't available" });
      return;
    }

    if (url.pathname === "/api/tts" && req.method === "POST") {
      if (!(req.headers["content-type"] || "").includes("application/json")) {
        send(res, 415, { error: "Expected JSON" });
        return;
      }
      const body = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8"));
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) {
        send(res, 400, { error: "text is required" });
        return;
      }
      const voice = typeof body.voice === "string" && /^[a-z]{2}_[a-z0-9_]+$/i.test(body.voice) ? body.voice : "";
      const speed = Number.isFinite(Number(body.speed)) ? Math.min(1.5, Math.max(0.6, Number(body.speed))) : 1;
      const started = Date.now();
      const signal = whenGone(res);
      const wav = await synthesize(text.slice(0, 2000), voice, speed, signal).catch((err) => {
        if (signal.aborted) return null;
        throw err;
      });
      if (!wav) return;
      console.log(`[voice] ${text.length} characters in ${((Date.now() - started) / 1000).toFixed(1)}s`);
      res.writeHead(200, { "Content-Type": "audio/wav", "Cache-Control": "no-store" });
      res.end(wav);
      return;
    }

    if (url.pathname === "/api/run" && (req.method === "GET" || req.method === "POST")) {
      const off = codeRunningOff(await readLocalConfig());
      if (req.method === "GET") {
        send(res, 200, off ? { off, languages: {} } : runInfo(url.searchParams.has("again")));
        return;
      }
      if (off) {
        send(res, 403, { error: `Running code is turned off in ${CONFIG_NAME}.` });
        return;
      }
      if (!(req.headers["content-type"] || "").includes("application/json")) {
        send(res, 415, { error: "Expected JSON" });
        return;
      }
      const body = JSON.parse((await readBody(req, 8 * 1024 * 1024)).toString("utf8"));
      // Pressing Stop, or closing the page, ends the run.
      const result = await runCode(body, { signal: whenGone(res) });
      console.log(`[run] ${body.language}: ${result.status} in ${(result.ms / 1000).toFixed(1)}s`);
      send(res, 200, result);
      return;
    }

    if (url.pathname === "/api/chat" && req.method === "POST") {
      if (!(req.headers["content-type"] || "").includes("application/json")) {
        send(res, 415, { error: "Expected JSON" });
        return;
      }
      const body = JSON.parse((await readBody(req, MAX_CHAT_BYTES)).toString("utf8"));
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const valid = messages.every(
        (m) => m && ["system", "user", "assistant"].includes(m.role) && typeof m.content === "string",
      );
      if (!messages.length || !valid) {
        send(res, 400, { error: "messages must be a list of {role, content}" });
        return;
      }
      const { picture } = body;
      if (picture !== undefined && !isPicture(picture)) {
        send(res, 400, { error: "picture must be a base64 PNG or JPEG" });
        return;
      }
      const requested = typeof body.aiModel === "string" ? body.aiModel : typeof body.claudeModel === "string" ? body.claudeModel : "";
      const role = ["judge", "partner"].includes(body.role) ? body.role : "interviewer";
      const started = Date.now();
      let firstAt = 0;
      let used = "";
      if (body.stream) {
        // Stream the reply as NDJSON lines so the app can start speaking early.
        const signal = whenGone(res);
        res.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
        try {
          const { model, content } = await askAI(messages, {
            role,
            model: requested,
            picture,
            signal,
            onDelta: (delta) => {
              if (!firstAt) firstAt = Date.now();
              res.write(`${JSON.stringify({ delta })}\n`);
            },
          });
          used = model;
          res.end(`${JSON.stringify({ done: true, content })}\n`);
        } catch (err) {
          if (signal.aborted) {
            console.log(`[chat] ${BACKEND.label} ${role}: stopped after ${((Date.now() - started) / 1000).toFixed(1)}s, you kept talking`);
            return;
          }
          res.end(`${JSON.stringify({ error: err.message })}\n`);
        }
      } else {
        const { model, content } = await askAI(messages, { role, model: requested, picture });
        used = model;
        send(res, 200, { content });
      }
      console.log(
        `[chat] ${BACKEND.label} ${role} (${used || "default model"}): ${firstAt ? `first words ${((firstAt - started) / 1000).toFixed(1)}s, ` : ""}done ${((Date.now() - started) / 1000).toFixed(1)}s`,
      );
      if (spent.calls) {
        const n = (tokens) => tokens.toLocaleString("en-US");
        console.log(
          `[tokens] since the app started: ${spent.calls} requests, ${n(spent.input)} read (${Math.round((100 * spent.reused) / (spent.input || 1))}% reused), ${n(spent.output)} written`,
        );
      }
      return;
    }

    if (url.pathname === "/api/transcribe" && req.method === "POST") {
      const mime = String(req.headers["content-type"] || "audio/webm");
      if (!mime.startsWith("audio/") && !mime.startsWith("video/")) {
        send(res, 415, { error: "Expected audio" });
        return;
      }
      const audio = await readBody(req, MAX_AUDIO_BYTES);
      const started = Date.now();
      const quick = String(req.headers["x-transcribe-mode"] || "") === "turn";
      const signal = whenGone(res);
      const segments = await transcribe(audio, mime, quick, signal).catch((err) => {
        if (signal.aborted) return null;
        throw err;
      });
      if (!segments) return;
      console.log(
        `[transcribe] ${quick ? "turn: " : ""}${segments.length} segments in ${((Date.now() - started) / 1000).toFixed(1)}s`,
      );
      send(res, 200, { segments });
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      send(res, 404, { error: "Not found" });
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(req, res);
      return;
    }
    send(res, 405, { error: "Method not allowed" });
  } catch (err) {
    console.error(`[error] ${err.message}`);
    send(res, err.status || 500, { error: err.message });
  }
});

/** Stop the background workers and kept-ready processes (used on exit and by tests). */
export function stopWorkers() {
  stopRuns();
  stopPhoneReview();
  clearTimeout(idleTimer);
  stopLoaded();
}

/** Start listening. Tests pass port 0 and no warm-up. */
export function startServer({ port = PORT, warm = true } = {}) {
  return new Promise((resolve) => {
    server.listen(port, HOST, () => {
      if (warm) {
        // In the background, so the first voice turn and the interviewer's first reply are quick.
        loadForInterview();
        stopWhenIdle();
      }
      resolve(server.address().port);
    });
  });
}

export { server, health, BACKEND };

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain && process.argv.includes("--check")) {
  const result = await health();
  console.log(JSON.stringify(result, null, 2));
  const ok = result.ai.ok && result.whisper.ok;
  console.log(
    ok
      ? `\n${BACKEND.label} and Whisper are ready.${result.voice.ok ? " Kokoro voice is ready." : " Kokoro voice isn't set up, so the browser's voice will be used (see LOCAL_SETUP.md)."}`
      : "\nSomething is missing. See LOCAL_SETUP.md.",
  );
  if (!result.codeRunning.ok) console.log(`Coding interviews work, but ${result.codeRunning.detail}`);
  process.exit(ok ? 0 : 1);
}

if (isMain) {
  process.on("exit", stopWorkers);
  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));
  await startServer();
  console.log(`Solve Out Loud is running at http://${HOST}:${PORT}`);
  console.log(
    `AI: ${BACKEND.label} (interviewer: ${BACKEND.defaults.interviewer}, judge: ${BACKEND.defaults.judge}, AI partner: ${BACKEND.defaults.partner}). ` +
      "Transcription: local Whisper. Press Ctrl+C to stop.",
  );
}
