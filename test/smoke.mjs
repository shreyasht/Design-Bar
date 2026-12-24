// Starts the real app the way a newcomer does (`npm run local`) and uses it once, with a
// stand-in for Claude Code. Run by the Windows job in ci.yml after `npm run setup`.
// `--voices` also makes Hobbs speak with Kokoro and has Whisper write down what he said.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { forSpawn, stopProgram } from "../server/windows.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IS_WIN = process.platform === "win32";
const BASE = "http://127.0.0.1:5180";
// People have names like this, and Windows puts them in the path of the temporary folder.
const temp = mkdtempSync(path.join(os.tmpdir(), "Zoë B "));
const pidFile = path.join(temp, "claude.pid");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, check, seconds) {
  for (let i = 0; i < seconds * 4; i++) {
    if (await check()) return;
    await wait(250);
  }
  throw new Error(`Waited ${seconds}s for: ${what}`);
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const post = (url, body, headers = { "Content-Type": "application/json" }, signal = undefined) =>
  fetch(`${BASE}${url}`, { method: "POST", headers: { Origin: BASE, ...headers }, body, signal });
const chat = (text, extra = {}, signal = undefined) =>
  post("/api/chat", JSON.stringify({ messages: [{ role: "system", content: "Be brief" }, { role: "user", content: text }], ...extra }), undefined, signal);

const start = forSpawn("npm", ["run", "local"]);
const app = spawn(start.cmd, start.args, {
  cwd: path.join(HERE, ".."),
  shell: start.shell,
  stdio: ["ignore", "inherit", "inherit"],
  env: {
    ...process.env,
    TEMP: temp,
    TMP: temp,
    TMPDIR: temp,
    FAKE_CLAUDE_PID: pidFile,
    // On Windows the stand-in is found as `claude` on the PATH, like the real one.
    ...(IS_WIN ? {} : { CLAUDE_BIN: path.join(HERE, "fixtures", "fake-claude.mjs") }),
  },
});

try {
  await until("the app to start", () => fetch(BASE).then((r) => r.ok, () => false), 180);
  assert.match(await (await fetch(BASE)).text(), /<div id="root">/);
  console.log("ok: the page opens");

  const reply = await (await chat("Hello")).json();
  assert.equal(reply.content, "Reply from sonnet. Had instructions.", JSON.stringify(reply));
  console.log("ok: Hobbs answers");

  const talkOver = new AbortController();
  const endless = await chat("write forever", { stream: true }, talkOver.signal);
  await endless.body.getReader().read();
  const pid = Number(readFileSync(pidFile, "utf8"));
  assert.ok(alive(pid));
  talkOver.abort();
  await until("Claude Code to stop when you talk over Hobbs", () => !alive(pid), 10);
  console.log("ok: talking over Hobbs stops Claude Code");

  const run = await (
    await post("/api/run", JSON.stringify({ language: "java", code: "class Solution { int f(int a) { return a * 2; } }", call: { method: "f" }, tests: [[2]] }))
  ).json();
  assert.equal(run.tests?.[0]?.output, 4, JSON.stringify(run));
  console.log("ok: Java code runs");

  if (process.argv.includes("--voices")) {
    const spoken = await post("/api/tts", JSON.stringify({ text: "Let’s talk about the database first." }));
    assert.equal(spoken.status, 200, await spoken.clone().text());
    const wav = await spoken.arrayBuffer();
    console.log(`ok: Hobbs speaks (${Math.round(wav.byteLength / 1024)} KB)`);
    const heard = await (await post("/api/transcribe", wav, { "Content-Type": "audio/wav", "X-Transcribe-Mode": "turn" })).json();
    assert.match(JSON.stringify(heard.segments), /let.?s talk about the database/i, JSON.stringify(heard));
    console.log(`ok: Whisper heard "${heard.segments.map((s) => s.text).join(" ")}"`);
  }
} finally {
  stopProgram(app);
}
