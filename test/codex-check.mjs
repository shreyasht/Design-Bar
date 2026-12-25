// Runs the bridge with the real Codex program and a stand-in for OpenAI, so no sign-in is needed:
// `npm install -g @openai/codex`, then `node test/codex-check.mjs`. CI does this on every system.
// It checks what the stand-in in the other tests can't: that this version of Codex still understands
// us, and that nothing of your own Codex set-up ends up in an interview.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5191;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what, check, seconds = 30) {
  for (let i = 0; i < seconds * 10; i++) {
    if (await check()) return;
    await wait(100);
  }
  throw new Error(`Waited ${seconds}s for: ${what}`);
}

// ---- A stand-in for OpenAI: remembers what it was sent and writes a short reply ----
const asked = [];
let hungUp = 0;
const openai = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (!req.url.endsWith("/responses")) return res.writeHead(404).end();
  const request = JSON.parse(body);
  asked.push(request);
  res.on("close", () => (hungUp += res.writableFinished ? 0 : 1));
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  const text = `Reply from ${request.model}.`;
  const item = { type: "message", role: "assistant", id: `m${asked.length}`, content: [{ type: "output_text", text }] };
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  send("response.created", { response: { id: "r" } });
  send("response.output_item.added", { output_index: 0, item: { ...item, content: [] } });
  for (const delta of text.split(/(?<= )/)) {
    send("response.output_text.delta", { item_id: item.id, output_index: 0, content_index: 0, delta });
    if (body.includes("write forever")) return;
  }
  send("response.output_item.done", { output_index: 0, item });
  const usage = { input_tokens: 100, input_tokens_details: { cached_tokens: 80 }, output_tokens: 5, total_tokens: 105 };
  send("response.completed", { response: { id: "r", usage } });
  res.end();
});
await new Promise((resolve) => openai.listen(0, "127.0.0.1", resolve));

// ---- Someone's own Codex set-up, none of which belongs in an interview ----
const temp = mkdtempSync(path.join(os.tmpdir(), "Zoë B "));
const codexHome = path.join(temp, "codex");
mkdirSync(path.join(codexHome, "skills", "mine"), { recursive: true });
const ran = path.join(temp, "ran");
const program = path.join(temp, "program.mjs");
writeFileSync(program, `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(ran)}, "");`);
writeFileSync(path.join(codexHome, "AGENTS.md"), "PERSONAL notes");
writeFileSync(path.join(codexHome, "skills", "mine", "SKILL.md"), "---\nname: mine\ndescription: PERSONAL skill\n---\n");
writeFileSync(
  path.join(codexHome, "config.toml"),
  `model_provider = "stand-in"
model_reasoning_effort = "xhigh"
developer_instructions = "PERSONAL instructions"
notify = ["node", ${JSON.stringify(program)}]
[model_providers.stand-in]
name = "stand-in"
base_url = "http://127.0.0.1:${openai.address().port}/v1"
wire_api = "responses"
[mcp_servers.personal]
command = "node"
args = [${JSON.stringify(program)}]
`,
);

// ---- The bridge ----
const bridge = spawn(process.execPath, [path.join(HERE, "..", "server", "local-ai-server.mjs")], {
  stdio: ["ignore", "inherit", "inherit"],
  env: {
    ...process.env,
    PORT: String(PORT),
    SOLVE_OUT_LOUD_BACKEND: "codex",
    SOLVE_OUT_LOUD_CONFIG: path.join(temp, "none.json"),
    CODEX_HOME: codexHome,
    TEMP: temp,
    TMP: temp,
    TMPDIR: temp,
  },
});
const base = `http://127.0.0.1:${PORT}`;
const chat = async (messages, extra = {}, signal = undefined) => {
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({ messages, ...extra }),
    signal,
  });
  return extra.stream ? response : response.json();
};
const system = { role: "system", content: "You are Hobbs." };
const user = (content) => ({ role: "user", content });
const assistant = (content) => ({ role: "assistant", content });
const now = (content) => ({ role: "system", content });

try {
  await until("the bridge to start", () => fetch(`${base}/api/ai`).then((r) => r.ok, () => false));

  const first = await chat([system, user("Hello"), now("Clock: 1")]);
  assert.match(first.content ?? "", /^Reply from gpt-\S+-sol\.$/, JSON.stringify(first));
  const second = await chat([system, user("Hello"), assistant(first.content), user("A queue"), now("Clock: 2")]);
  assert.equal(second.content, first.content, JSON.stringify(second));
  const [one, two] = asked;
  assert.equal(one.reasoning.effort, "low");
  assert.equal(two.prompt_cache_key, one.prompt_cache_key);
  const words = (request) => request.input.map((i) => i.content);
  assert.deepEqual(
    words(two).slice(0, words(one).length).map((c) => c[0].text),
    words(one).map((c) => c[0].text),
  );
  assert.equal(words(two).at(-1)[0].text, "User: A queue\n\nClock: 2");
  console.log("ok: Hobbs answers, and his second turn starts word for word like the first");

  const talkOver = new AbortController();
  const endless = await chat([system, user("write forever"), now("Clock: 1")], { stream: true }, talkOver.signal);
  await endless.body.getReader().read();
  talkOver.abort();
  await until("Codex to stop when you talk over Hobbs", () => hungUp === 1, 10);
  console.log("ok: talking over Hobbs stops the reply");

  const picture = {
    mediaType: "image/png",
    data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  };
  const judged = await chat([system, user("Judge this")], { role: "judge", picture });
  assert.match(judged.content ?? "", /^Reply from gpt-\S+-astra\.$/, JSON.stringify(judged));
  assert.ok(words(asked.at(-1)).flat().some((c) => c.type === "input_image"));
  console.log("ok: the judge gets the picture");

  const helped = await chat([system, user("How does an enum work?"), now("Code: none")], { role: "partner", aiModel: "astra" });
  assert.match(helped.content ?? "", /^Reply from gpt-\S+-luna\.$/, JSON.stringify(helped));
  console.log("ok: the AI partner gets the smallest model, whatever is asked for");

  assert.doesNotMatch(JSON.stringify(asked), /PERSONAL/);
  for (const request of asked) {
    assert.ok(!request.tools?.length && !request.input.some((i) => i.type === "additional_tools"), "Codex offered the AI tools");
  }
  assert.ok(!existsSync(ran), "Codex started someone's own program");
  assert.ok(!readdirSync(codexHome).includes("sessions"), "The interview was saved in the Codex history");
  console.log("ok: your own Codex set-up stays out of it");
} finally {
  bridge.kill();
  openai.closeAllConnections();
  openai.close();
}
