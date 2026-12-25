#!/usr/bin/env node
// Stands in for `codex app-server` in tests: the few requests codex.mjs makes, no network.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const { FAKE_CODEX_LOG, FAKE_CODEX_VERSION = "0.180.0", FAKE_CODEX_SIGNED_OUT } = process.env;
if (process.argv[2] === "--version") {
  console.log(`codex-cli ${FAKE_CODEX_VERSION} (fake)`);
  process.exit(0);
}
const send = (message) => console.log(JSON.stringify(message));
const log = (entry) => FAKE_CODEX_LOG && appendFileSync(FAKE_CODEX_LOG, `${JSON.stringify(entry)}\n`);
const listed = (model, isDefault = false) => ({ id: model, model, isDefault });
const models = [listed("gpt-6.3-astra", true), listed("gpt-6.2-sol"), listed("gpt-6.1-sol"), listed("gpt-6-luna"), listed("gpt-5.6-luna")].filter(
  (m) => !process.env.FAKE_CODEX_NO_LUNA || !m.model.endsWith("luna"),
);
const threads = new Map();

function startTurn(id, { threadId, input, effort }) {
  const thread = threads.get(threadId);
  thread.turns += 1;
  const turnId = `${threadId}-${thread.turns}`;
  const tell = (method, params) => send({ method, params: { threadId, turnId, ...params } });
  const end = (status, error = null) => tell("turn/completed", { turn: { id: turnId, status, error } });
  send({ id, result: { turn: { id: turnId } } });
  const text = input.find((i) => i.type === "text").text;
  if (text.includes("write forever")) {
    tell("item/agentMessage/delta", { itemId: "a", delta: "Well " });
    thread.interrupt = () => end("interrupted");
    return;
  }
  if (text.includes("send me elsewhere")) {
    tell("model/rerouted", { fromModel: thread.model, toModel: "gpt-6.3-astra", reason: "other" });
    thread.interrupt = () => end("interrupted");
    return;
  }
  if (text.includes("use up the plan")) return end("failed", { message: "You've hit your usage limit." });
  // Real Codex can say what it's about to do first; that isn't part of the reply.
  tell("item/started", { item: { type: "agentMessage", id: "aside", phase: "commentary" } });
  tell("item/agentMessage/delta", { itemId: "aside", delta: "Let me think. " });
  const pictures = input.filter((i) => i.type === "image").map((i) => i.url.split(";")[0]);
  const reply = `Reply ${thread.turns} from ${thread.model} (${effort}).${pictures.length ? ` Saw ${pictures}.` : ""}`;
  for (const word of reply.split(/(?<= )/)) tell("item/agentMessage/delta", { itemId: "a", delta: word });
  tell("thread/tokenUsage/updated", { tokenUsage: { last: { inputTokens: 100, cachedInputTokens: 80, outputTokens: 5 } } });
  end("completed");
}

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  log({ method, params });
  const answer = (result) => send({ id, result });
  if (method === "initialize") answer({ userAgent: `solve-out-loud/${FAKE_CODEX_VERSION} (test)` });
  else if (method === "account/read") answer({ account: FAKE_CODEX_SIGNED_OUT ? null : { type: "chatgpt" }, requiresOpenaiAuth: true });
  else if (method === "model/list") answer({ data: models, nextCursor: null });
  else if (method === "thread/start") {
    const thread = { id: `t${threads.size + 1}` };
    threads.set(thread.id, { model: params.model, turns: 0 });
    answer({ thread });
  } else if (method === "turn/start") startTurn(id, params);
  else if (method === "turn/interrupt") {
    answer({});
    threads.get(params.threadId).interrupt?.();
  } else if (id !== undefined) answer({});
}
