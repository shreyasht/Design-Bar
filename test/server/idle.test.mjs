// With no interview running, the bridge stops the voice, Whisper and the AI tool; while one runs, never.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const SERVER = path.resolve(FIXTURES, "..", "..", "server", "local-ai-server.mjs");
const IDLE_MS = 1000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Start the server with stand-ins for the programs it runs, then stop it. */
async function withServer(backend, fn) {
  const home = mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-idle-"));
  writeFileSync(path.join(home, "config.json"), JSON.stringify({ ai: { backend } }));
  const port = 35000 + Math.floor(Math.random() * 5000);
  const child = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env,
      HOME: home,
      PORT: String(port),
      IDLE_MS: String(IDLE_MS),
      SOLVE_OUT_LOUD_CONFIG: path.join(home, "config.json"),
      CLAUDE_BIN: path.join(FIXTURES, "fake-claude.mjs"),
      CODEX_BIN: path.join(FIXTURES, "fake-codex.mjs"),
      WHISPER_PYTHON: path.join(FIXTURES, "fake-python.mjs"),
      TTS_PYTHON: path.join(FIXTURES, "fake-python.mjs"),
    },
  });
  /** The programs the server has running now, by process id. */
  const loaded = () => {
    const rows = execFileSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).trim().split("\n");
    return Object.fromEntries(
      rows
        .map((row) => row.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/))
        .filter((row) => row && Number(row[2]) === child.pid)
        .map(([, pid, , command]) => [command.match(/transcribe|tts|fake-claude|fake-codex/)?.[0], pid]),
    );
  };
  const call = (url, options = {}) =>
    fetch(`http://127.0.0.1:${port}${url}`, { ...options, headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } });
  try {
    await fn({ loaded, call });
  } finally {
    child.kill();
  }
}

const names = (loaded) => Object.keys(loaded()).sort();
const patiently = { timeout: 10_000, interval: 50 };

describe.each([
  ["claude", "fake-claude"],
  ["codex", "fake-codex"],
])("freeing memory with %s", (backend, tool) => {
  const all = [tool, "transcribe", "tts"].sort();

  it("stops everything when idle and starts it again for the next interview", async () => {
    await withServer(backend, async ({ loaded, call }) => {
      await vi.waitFor(() => expect(names(loaded)).toEqual(all), patiently);
      await vi.waitFor(() => expect(names(loaded)).toEqual([]), patiently);

      // Opening an interview loads everything; not starting it lets go again.
      expect((await call("/api/interview", { method: "POST" })).status).toBe(200);
      await vi.waitFor(() => expect(names(loaded)).toEqual(all), patiently);
      await vi.waitFor(() => expect(names(loaded)).toEqual([]), patiently);

      // What's needed later starts by itself.
      expect((await call("/api/tts", { method: "POST", body: JSON.stringify({ text: "hi" }) })).status).toBe(200);
      const reply = await call("/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) });
      expect(reply.status).toBe(200);
    });
  });

  it("never stops anything while an interview runs, however quiet it is", async () => {
    await withServer(backend, async ({ loaded, call }) => {
      await vi.waitFor(() => expect(names(loaded)).toEqual(all), patiently);
      const interview = new AbortController();
      await call("/api/interview", { signal: interview.signal });
      const before = loaded();
      // A request that comes and goes doesn't start the countdown either.
      await call("/api/tts/voices");
      await wait(IDLE_MS * 3);
      expect(loaded()).toEqual(before);

      interview.abort();
      await wait(IDLE_MS / 2);
      expect(loaded()).toEqual(before);
      await vi.waitFor(() => expect(names(loaded)).toEqual([]), patiently);
    });
  });
});
