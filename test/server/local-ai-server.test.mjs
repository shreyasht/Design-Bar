// End-to-end tests for the local bridge, with stand-in programs for Claude Code,
// Whisper and Kokoro (test/fixtures), a temporary home folder and no network.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const PORT = 25000 + Math.floor(Math.random() * 5000);
const home = mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-home-"));
let base;
let mod;

function headers(extra = {}) {
  return { Origin: `http://127.0.0.1:${PORT}`, ...extra };
}
const json = (body) => ({
  method: "POST",
  headers: headers({ "Content-Type": "application/json" }),
  body: JSON.stringify(body),
});

beforeAll(async () => {
  Object.assign(process.env, {
    HOME: home,
    USERPROFILE: home,
    PORT: String(PORT),
    CLAUDE_BIN: path.join(FIXTURES, "fake-claude.mjs"),
    WHISPER_PYTHON: path.join(FIXTURES, "fake-python.mjs"),
    TTS_PYTHON: path.join(FIXTURES, "fake-python.mjs"),
    FAKE_TTS_LOG: path.join(home, "tts.log"),
    FAKE_CLAUDE_PID: path.join(home, "claude.pid"),
    SOLVE_OUT_LOUD_CONFIG: path.join(home, "no-config.json"),
    FAKE_CLAUDE_LOG: path.join(home, "claude.log"),
  });
  delete process.env.SOLVE_OUT_LOUD_BACKEND;
  delete process.env.CLAUDE_MODEL;
  mod = await import("../../server/local-ai-server.mjs");
  await mod.startServer({ port: PORT, warm: false });
  base = `http://127.0.0.1:${PORT}`;
}, 30_000);

afterAll(async () => {
  mod?.stopWorkers();
  await new Promise((resolve) => mod?.server.close(resolve));
  rmSync(home, { recursive: true, force: true });
});

describe("request checks", () => {
  it("refuses another origin", async () => {
    const res = await fetch(`${base}/api/ai`, { headers: { Origin: "https://evil.example" } });
    expect(res.status).toBe(403);
  });

  // fetch won't send a made-up Host or leave a header out, so these go by hand.
  const raw = (method, url, given, body) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port: PORT, method, path: url, headers: given }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on("error", reject);
      req.end(body);
    });
  const own = `127.0.0.1:${PORT}`;
  const run = JSON.stringify({ language: "java", code: "class Solution { public static void main(String[] a) {} }" });
  const post = { "Content-Type": "application/json" };

  it.each([
    ["another website", { ...post, Host: own, Origin: "https://evil.example" }],
    ["no Origin at all", { ...post, Host: own }],
    ["an unnamed page, like a sandboxed frame", { ...post, Host: own, Origin: "null" }],
    ["another project's page on this computer", { ...post, Host: own, Origin: "http://127.0.0.1:5173" }],
    ["localhost talking to 127.0.0.1", { ...post, Host: own, Origin: `http://localhost:${PORT}` }],
    ["a website posing as this computer", { ...post, Host: "evil.example", Origin: "http://evil.example" }],
    ["a request the browser marks as from elsewhere", { ...post, Host: own, Origin: `http://${own}`, "Sec-Fetch-Site": "cross-site" }],
  ])("never runs code for %s", async (_name, given) => {
    expect(await raw("POST", "/api/run", given, run)).toBe(403);
  });

  it("never runs code sent as a plain form", async () => {
    expect(await raw("POST", "/api/run", { Host: own, Origin: `http://${own}`, "Content-Type": "text/plain" }, run)).toBe(415);
  });

  it("doesn't tell a browser that other websites may call it", async () => {
    expect(await raw("OPTIONS", "/api/run", { Host: own, Origin: "https://evil.example", "Access-Control-Request-Method": "POST" })).toBe(403);
  });

  it("refuses reads another website triggers, but opens the page for a link", async () => {
    expect(await raw("GET", "/api/config", { Host: own, "Sec-Fetch-Site": "cross-site" })).toBe(403);
    expect(await raw("GET", "/api/config", { Host: own, "Sec-Fetch-Site": "same-origin" })).toBe(200);
    expect(await raw("GET", "/", { Host: own, "Sec-Fetch-Site": "cross-site" })).not.toBe(403);
  });

  it("answers its own origin and reports the AI tool", async () => {
    const res = await fetch(`${base}/api/ai`, { headers: headers() });
    expect(await res.json()).toEqual({
      backend: "claude",
      label: "Claude Code",
      models: { interviewer: "sonnet", judge: "opus", partner: "haiku" },
    });
  });

  it("returns 404 for unknown API paths", async () => {
    const res = await fetch(`${base}/api/nope`, { headers: headers() });
    expect(res.status).toBe(404);
  });

  it("returns config settings (none here)", async () => {
    const res = await fetch(`${base}/api/config`, { headers: headers() });
    expect(await res.json()).toEqual({ settings: {} });
  });
});

describe("chat", () => {
  const messages = [
    { role: "system", content: "Be an interviewer." },
    { role: "user", content: "Hi" },
    { role: "assistant", content: "Hello" },
    { role: "user", content: "Next" },
  ];

  it("rejects bad messages", async () => {
    const res = await fetch(`${base}/api/chat`, json({ messages: [{ role: "robot", content: 1 }] }));
    expect(res.status).toBe(400);
  });

  it("rejects non-JSON", async () => {
    const res = await fetch(`${base}/api/chat`, { method: "POST", headers: headers({ "Content-Type": "text/plain" }), body: "x" });
    expect(res.status).toBe(415);
  });

  it("answers with the interviewer's default model and passes the instructions", async () => {
    const res = await fetch(`${base}/api/chat`, json({ role: "interviewer", messages }));
    const body = await res.json();
    expect(body.content).toBe("Reply from sonnet. Had instructions.");
  });

  it("uses the judge's default model", async () => {
    const res = await fetch(`${base}/api/chat`, json({ role: "judge", messages }));
    expect((await res.json()).content).toContain("Reply from opus.");
  });

  it("uses a requested model, and ignores an unsafe one", async () => {
    const ok = await fetch(`${base}/api/chat`, json({ role: "judge", aiModel: "haiku", messages }));
    expect((await ok.json()).content).toContain("Reply from haiku.");
    const bad = await fetch(`${base}/api/chat`, json({ role: "judge", aiModel: "--evil", messages }));
    expect((await bad.json()).content).toContain("Reply from opus.");
  });

  it("keeps the AI partner on Haiku, whatever is asked for", async () => {
    for (const aiModel of ["", "opus", "claude-sonnet-9"]) {
      const res = await fetch(`${base}/api/chat`, json({ role: "partner", aiModel, messages }));
      expect((await res.json()).content).toContain("Reply from haiku.");
    }
    // Claude Code is told not to go on with another model by itself; for the others that stays as it was.
    await fetch(`${base}/api/chat`, json({ role: "interviewer", messages }));
    const asked = readFileSync(process.env.FAKE_CLAUDE_LOG, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.event === "asked");
    expect(asked.at(-2).env.CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK).toBe("1");
    expect(asked.at(-1).env.CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK).toBeUndefined();
  });

  it("passes a picture to Claude Code, and refuses anything that isn't one", async () => {
    const picture = { mediaType: "image/png", data: "iVBORw0KGgo=" };
    const ok = await fetch(`${base}/api/chat`, json({ role: "judge", messages, picture }));
    expect((await ok.json()).content).toBe("Reply from opus. Had instructions. Saw image/png.");
    for (const bad of [{ mediaType: "image/svg+xml", data: "aGk=" }, { mediaType: "image/png", data: "../etc/passwd" }, "x", null]) {
      const res = await fetch(`${base}/api/chat`, json({ role: "judge", messages, picture: bad }));
      expect(res.status).toBe(400);
    }
  });

  it("streams the reply as NDJSON", async () => {
    const res = await fetch(`${base}/api/chat`, json({ messages, stream: true }));
    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    const deltas = lines.filter((l) => l.delta).map((l) => l.delta).join("");
    expect(deltas.trim()).toBe("Reply from sonnet. Had instructions.");
    expect(lines.at(-1)).toEqual({ done: true, content: "Reply from sonnet. Had instructions." });
  });

  /** What the stand-in Claude Code was given while `work` ran. */
  async function given(work) {
    rmSync(process.env.FAKE_CLAUDE_LOG, { force: true });
    await work();
    return readFileSync(process.env.FAKE_CLAUDE_LOG, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  }
  const ask = (body) => fetch(`${base}/api/chat`, json(body)).then((res) => res.json());

  it("sends each turn so that Claude can reuse everything it read the turn before", async () => {
    const later = [...messages, { role: "assistant", content: "Okay" }, { role: "user", content: "Then" }];
    const [first, second] = await given(async () => {
      await ask({ messages: [...messages, { role: "system", content: "Clock: 5 of 45" }] });
      await ask({ messages: [...later, { role: "system", content: "Clock: 6 of 45" }] });
    });
    const marked = (turn) => turn.content.findIndex((c) => c.cache_control);
    const texts = (turn) => turn.content.map((c) => c.text);
    // The mark sits on your last words; only the clock comes after it.
    expect(first.content[marked(first)]).toMatchObject({ text: "User: Next\n\n", cache_control: { ttl: "1h" } });
    expect(texts(first).slice(marked(first) + 1)).toEqual(["Clock: 5 of 45"]);
    expect(first.content.filter((c) => c.cache_control)).toHaveLength(1);
    // The next turn starts with the very same pieces.
    expect(texts(second).slice(0, marked(first) + 1)).toEqual(texts(first).slice(0, marked(first) + 1));
    expect(texts(second).at(-1)).toBe("Clock: 6 of 45");
    // Claude Code's own marks would be a second charge for text that never comes back.
    expect(first.env).toEqual({ DISABLE_PROMPT_CACHING: "1", CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" });
  });

  it("doesn't pay to keep a question that's asked only once", async () => {
    const [once] = await given(() => ask({ messages: [messages[0], messages[1]] }));
    expect(once.content.some((c) => c.cache_control)).toBe(false);
  });

  it("lets the judge's three runs share one reading of the interview", async () => {
    const judge = { role: "judge", messages: [messages[0], messages[1]] };
    const seen = await given(() => Promise.all([ask(judge), ask(judge), ask(judge)]));
    expect(seen.map((s) => s.event)).toEqual(["asked", "reading", ...seen.slice(2).map((s) => s.event)]);
    expect(seen.filter((s) => s.event === "asked")).toHaveLength(3);
    expect(seen[0].content.at(-1).cache_control).toEqual({ type: "ephemeral" });
  });
});

describe("a reply that isn't needed any more", () => {
  it("stops the AI when the browser drops the request", async () => {
    const stop = new AbortController();
    const res = await fetch(`${base}/api/chat`, {
      ...json({ messages: [{ role: "user", content: "write forever" }], stream: true }),
      signal: stop.signal,
    });
    await res.body.getReader().read(); // it's writing
    const pid = Number(readFileSync(path.join(home, "claude.pid"), "utf8"));
    const running = () => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    expect(running()).toBe(true);
    stop.abort();
    for (let i = 0; i < 100 && running(); i++) await new Promise((r) => setTimeout(r, 20));
    expect(running()).toBe(false);
    // The next turn is answered as usual.
    const next = await fetch(`${base}/api/chat`, json({ messages: [{ role: "user", content: "hi" }] }));
    expect((await next.json()).content).toContain("Reply from");
  });

  it("skips voice clips nobody waits for, so the next reply is heard sooner", async () => {
    const stop = new AbortController();
    const slow = fetch(`${base}/api/tts`, json({ text: "slow" }));
    await new Promise((r) => setTimeout(r, 200));
    const dropped = ["two", "three"].map((text) => fetch(`${base}/api/tts`, { ...json({ text }), signal: stop.signal }).catch(() => "dropped"));
    await new Promise((r) => setTimeout(r, 50));
    stop.abort();
    const next = fetch(`${base}/api/tts`, json({ text: "next" }));
    expect(await Promise.all(dropped)).toEqual(["dropped", "dropped"]);
    expect((await slow).status).toBe(200);
    expect((await next).status).toBe(200);
    expect(readFileSync(path.join(home, "tts.log"), "utf8").trim().split("\n")).toEqual(["slow", "next"]);
  });
});

describe("running code", () => {
  const send = (body) => fetch(`${base}/api/run`, json(body));

  it("runs it, or says what's missing", async () => {
    const info = await (await fetch(`${base}/api/run`, { headers: headers() })).json();
    const res = await send({ language: "java", code: "class Solution { int f(int a) { return a + 1; } }", call: { method: "f" }, tests: [[1]] });
    const body = await res.json();
    if (info.languages.java.ok) expect(body).toMatchObject({ status: "ok", tests: [{ output: 2 }] });
    else expect(body.error).toMatch(/Java isn't installed/);
  });

  it("explains a request it can't use", async () => {
    const res = await send({ language: "cobol", code: "x" });
    expect(res.status).toBe(400);
  });

  it("can be turned off for good in the config file", async () => {
    const file = path.join(home, "no-config.json");
    writeFileSync(file, JSON.stringify({ allowCodeRunning: false }));
    const res = await send({ language: "java", code: "class Solution {}" });
    const info = await (await fetch(`${base}/api/run`, { headers: headers() })).json();
    rmSync(file);
    expect(res.status).toBe(403);
    expect(info).toEqual({ off: true, languages: {} });
  });
});

describe("transcription", () => {
  const audio = Buffer.alloc(3000, 1);

  it("uses the quick mode for voice turns", async () => {
    const res = await fetch(`${base}/api/transcribe`, {
      method: "POST",
      headers: headers({ "Content-Type": "audio/wav", "X-Transcribe-Mode": "turn" }),
      body: audio,
    });
    expect((await res.json()).segments[0].text).toBe("quick 3000");
  });

  it("uses the full mode for recordings", async () => {
    const res = await fetch(`${base}/api/transcribe`, {
      method: "POST",
      headers: headers({ "Content-Type": "audio/webm" }),
      body: audio,
    });
    expect((await res.json()).segments[0].text).toBe("full 3000");
  });

  it("refuses non-audio", async () => {
    const res = await fetch(`${base}/api/transcribe`, { method: "POST", headers: headers({ "Content-Type": "text/plain" }), body: "x" });
    expect(res.status).toBe(415);
  });
});

describe("voice", () => {
  it("lists Kokoro voices and makes a WAV", async () => {
    const voices = await fetch(`${base}/api/tts/voices`, { headers: headers() });
    expect((await voices.json()).voices).toContain("bm_george");
    const res = await fetch(`${base}/api/tts`, json({ text: "Hello there.", voice: "bm_george" }));
    expect(res.headers.get("content-type")).toBe("audio/wav");
    const wav = Buffer.from(await res.arrayBuffer());
    expect(wav.subarray(0, 4).toString()).toBe("RIFF");
  });

  it("needs text", async () => {
    const res = await fetch(`${base}/api/tts`, json({ text: " " }));
    expect(res.status).toBe(400);
  });
});

describe("disk backup", () => {
  const dir = "~/SolveOutLoudTest";

  it("writes, lists, reads and trashes files inside the home folder", async () => {
    const put = await fetch(`${base}/api/backup/write?dir=${dir}&path=canvases/a.json`, {
      method: "PUT",
      headers: headers({ "Content-Type": "application/octet-stream" }),
      body: '{"x":1}',
    });
    expect(put.status).toBe(200);
    expect(readFileSync(path.join(home, "SolveOutLoudTest", "canvases", "a.json"), "utf8")).toBe('{"x":1}');

    const list = await (await fetch(`${base}/api/backup/list?dir=${dir}`, { headers: headers() })).json();
    expect(list.dir).toBe(path.join(home, "SolveOutLoudTest"));

    const file = await fetch(`${base}/api/backup/file?dir=${dir}&path=canvases/a.json`, { headers: headers() });
    expect(await file.text()).toBe('{"x":1}');

    const trash = await fetch(`${base}/api/backup/trash?dir=${dir}&path=canvases/a.json`, { method: "POST", headers: headers() });
    expect(trash.status).toBe(200);
    expect(existsSync(path.join(home, "SolveOutLoudTest", "canvases", "a.json"))).toBe(false);
  });

  it("returns 404 for a missing file", async () => {
    const res = await fetch(`${base}/api/backup/file?dir=${dir}&path=nope.json`, { headers: headers() });
    expect(res.status).toBe(404);
  });

  it("keeps an absolute-looking path inside the backup folder", async () => {
    const res = await fetch(`${base}/api/backup/file?dir=${dir}&path=/etc/passwd`, { headers: headers() });
    expect(res.status).toBe(404);
  });

  it.each([
    ["a folder outside home", `/api/backup/info?dir=/etc`],
    ["the home folder itself", `/api/backup/info?dir=~`],
    ["a path with ..", `/api/backup/file?dir=${dir}&path=../secret`],
  ])("refuses %s", async (_name, url) => {
    const res = await fetch(`${base}${url}`, { headers: headers() });
    expect(res.status).toBe(400);
  });
});

describe("scorecards", () => {
  it("commits only the scorecard and pushes to the configured repo", async () => {
    const remote = path.join(home, "remote.git");
    const clone = path.join(home, "notes");
    const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
    git(home, "init", "--bare", "-b", "main", remote);
    git(home, "clone", remote, clone);
    git(clone, "config", "user.email", "test@example.com");
    git(clone, "config", "user.name", "Test");
    git(clone, "commit", "--allow-empty", "-m", "start");
    git(clone, "push", "-u", "origin", "HEAD:main");

    const res = await fetch(
      `${base}/api/feedback`,
      json({ repoPath: "~/notes", folder: "feedback", fileName: "2026-01-01-url-shortener.md", markdown: "# Score\n" }),
    );
    const body = await res.json();
    expect(body).toMatchObject({ written: true, committed: true, pushed: true });
    expect(git(remote, "log", "--oneline", "main")).toMatch(/Interview feedback/);
  });

  it("refuses a bad file name and a repo outside home", async () => {
    const bad = await fetch(`${base}/api/feedback`, json({ repoPath: "~/notes", fileName: "../x.md", markdown: "" }));
    expect(bad.status).toBe(400);
    const outside = await fetch(`${base}/api/feedback`, json({ repoPath: "/tmp", fileName: "a.md", markdown: "" }));
    expect(outside.status).toBe(400);
  });
});

describe("health", () => {
  it("reports each part", async () => {
    const result = await mod.health();
    expect(result.ai).toMatchObject({ ok: true, backend: "claude" });
    expect(result.whisper.ok).toBe(true);
    expect(result.voice.ok).toBe(true);
    expect(result.backup.ok).toBe(true);
    expect(result.feedbackRepo.ok).toBe(true);
  });
});
