#!/usr/bin/env node
// Stands in for the `claude` CLI in tests: answers stream-json or one-off JSON, no network.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log("0.0.0 (fake claude)");
  process.exit(0);
}
const model = args.includes("--model") ? args[args.indexOf("--model") + 1] : "default";
const input = readFileSync(0, "utf8");
if (process.env.FAKE_CLAUDE_FAIL && args.includes("--input-format")) {
  console.error("error: unknown option '--input-format'");
  process.exit(1);
}
// Claude Code can go on with another model than the one it was asked for.
const answering = `claude-${process.env.FAKE_CLAUDE_ANSWERS_AS || model}-9`;
if (!args.includes("--input-format")) {
  console.log(JSON.stringify({ type: "result", is_error: false, result: `one-off ${model}: ${input.length}`, modelUsage: { [answering]: {} } }));
  process.exit(0);
}
const msg = JSON.parse(input.trim().split("\n")[0]);
/** For tests that check what was sent, and when. */
const log = (entry) => process.env.FAKE_CLAUDE_LOG && appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify(entry)}\n`);
const { DISABLE_PROMPT_CACHING, CLAUDE_CODE_DISABLE_CLAUDE_MDS, CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK } = process.env;
log({ event: "asked", content: msg.message.content, env: { DISABLE_PROMPT_CACHING, CLAUDE_CODE_DISABLE_CLAUDE_MDS, CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK } });
if (model === "opus") {
  await new Promise((resolve) => setTimeout(resolve, 300));
  log({ event: "reading" });
}
const usage = { input_tokens: 10, cache_creation_input_tokens: 10, cache_read_input_tokens: 80, output_tokens: 5 };
console.log(JSON.stringify({ type: "stream_event", event: { type: "message_start", message: { model: answering, usage } } }));
const text = msg.message.content.find((c) => c.type === "text").text;
const pictures = msg.message.content.filter((c) => c.type === "image").map((c) => c.source.media_type);
const reply =
  `Reply from ${model}. ${text.includes("<instructions>") ? "Had instructions." : "No instructions."}` +
  (pictures.length ? ` Saw ${pictures.join(", ")}.` : "");
// "write forever": starts a reply and never ends it, for tests that stop it.
if (text.includes("write forever")) {
  if (process.env.FAKE_CLAUDE_PID) writeFileSync(process.env.FAKE_CLAUDE_PID, String(process.pid));
  console.log(JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Well " } } }));
  await new Promise((resolve) => setTimeout(resolve, 60_000));
}
for (const word of reply.split(" ")) {
  console.log(
    JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: `${word} ` } } }),
  );
}
console.log(JSON.stringify({ type: "result", is_error: false, result: reply, usage }));
