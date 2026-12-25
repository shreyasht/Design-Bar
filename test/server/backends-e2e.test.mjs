// The bridge with Codex (a stand-in), and Claude Code's fallback.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const SERVER = path.resolve(FIXTURES, "..", "..", "server", "local-ai-server.mjs");

/** Start the server in its own process with this config, run `fn`, then stop it. */
async function withServer(config, env, fn) {
  const home = mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-e2e-"));
  const configFile = path.join(home, "config.json");
  writeFileSync(configFile, JSON.stringify(config));
  const port = 30000 + Math.floor(Math.random() * 5000);
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env,
      HOME: home,
      PORT: String(port),
      SOLVE_OUT_LOUD_CONFIG: configFile,
      CLAUDE_BIN: path.join(FIXTURES, "fake-claude.mjs"),
      CODEX_BIN: path.join(FIXTURES, "fake-codex.mjs"),
      WHISPER_PYTHON: path.join(FIXTURES, "fake-python.mjs"),
      TTS_PYTHON: path.join(FIXTURES, "fake-python.mjs"),
      PATH: `${FIXTURES}${path.delimiter}${process.env.PATH}`,
      ...env,
    },
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  try {
    for (let i = 0; i < 100 && !log.includes("running at"); i++) await new Promise((r) => setTimeout(r, 50));
    const chat = async (body) => {
      const res = await fetch(`http://127.0.0.1:${port}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: `http://127.0.0.1:${port}` },
        body: JSON.stringify(body),
      });
      return res.json();
    };
    await fn(chat, () => log);
  } finally {
    child.kill();
  }
}

const messages = [
  { role: "system", content: "Be brief please" },
  { role: "user", content: "Hello" },
];

describe("Codex backend", () => {
  it("answers as Hobbs and as the judge, who gets the picture", async () => {
    await withServer({ ai: { backend: "codex" } }, {}, async (chat, log) => {
      await vi.waitFor(() => expect(log()).toContain("AI: Codex (interviewer: sol, judge: astra, AI partner: luna)"));
      expect((await chat({ messages })).content).toBe("Reply 1 from gpt-6.2-sol (low).");
      const picture = { mediaType: "image/png", data: "iVBORw0KGgo=" };
      expect((await chat({ role: "judge", messages, picture })).content).toBe("Reply 1 from gpt-6.3-astra (medium). Saw data:image/png.");
      await vi.waitFor(() => expect(log()).toContain("[tokens] since the app started: 2 requests, 200 read (80% reused), 10 written"));
    });
  });
});

describe("a config that can't work", () => {
  it("refuses to start with a broken config", () => {
    const home = mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-bad-"));
    const configFile = path.join(home, "config.json");
    writeFileSync(configFile, JSON.stringify({ ai: { backend: "nope" } }));
    let message = "";
    try {
      execFileSync(process.execPath, [SERVER], { env: { ...process.env, HOME: home, SOLVE_OUT_LOUD_CONFIG: configFile }, encoding: "utf8", stdio: "pipe" });
    } catch (err) {
      message = String(err.stderr);
    }
    expect(message).toContain('Unknown AI backend "nope"');
  });
});

describe("the AI partner's model", () => {
  const partner = { role: "partner", messages };

  it("says so when Claude Code answers with a bigger one, and doesn't ask again", async () => {
    await withServer({}, { FAKE_CLAUDE_ANSWERS_AS: "sonnet" }, async (chat, log) => {
      const { error, content } = await chat(partner);
      expect(content).toBeUndefined();
      expect(error).toBe("Your AI partner only runs on Haiku, the smallest Claude Code model, and that didn't work: Claude Code answered with claude-sonnet-9 instead");
      expect(log()).not.toContain("one-off run");
      expect((await chat({ messages })).content).toContain("Reply from sonnet.");
    });
  });

  it("is checked in a one-off run too", async () => {
    await withServer({}, { FAKE_CLAUDE_FAIL: "1", FAKE_CLAUDE_ANSWERS_AS: "opus" }, async (chat) => {
      expect((await chat(partner)).error).toContain("claude-opus-9 instead");
    });
    await withServer({}, { FAKE_CLAUDE_FAIL: "1" }, async (chat) => {
      expect((await chat(partner)).content).toMatch(/^one-off haiku/);
    });
  });

  it("is Luna with Codex, or nothing", async () => {
    await withServer({ ai: { backend: "codex", interviewerModel: "astra" } }, {}, async (chat) => {
      expect((await chat(partner)).content).toContain("from gpt-6-luna");
    });
    await withServer({ ai: { backend: "codex" } }, { FAKE_CODEX_NO_LUNA: "1" }, async (chat) => {
      expect((await chat(partner)).error).toContain("Your Codex account has no Luna");
      expect((await chat({ messages })).content).toContain("from gpt-6.2-sol");
    });
  });
});

describe("token count", () => {
  it("adds up what Claude Code says each reply used", async () => {
    await withServer({}, {}, async (chat, log) => {
      await chat({ messages });
      await chat({ messages });
      await vi.waitFor(() => expect(log()).toContain("[tokens] since the app started: 2 requests, 200 read (80% reused), 10 written"));
    });
  });
});

describe("Claude Code fallback", () => {
  it("falls back to a one-off run when the kept-ready mode fails", async () => {
    await withServer({}, { FAKE_CLAUDE_FAIL: "1" }, async (chat, log) => {
      // The one-off run can't take a picture; it still answers from the text.
      const picture = { mediaType: "image/png", data: "iVBORw0KGgo=" };
      expect((await chat({ messages, picture })).content).toMatch(/^one-off sonnet: \d+$/);
      expect(log()).toContain("using a one-off run");
      // Once it's known not to work, later turns go straight to the one-off run.
      expect((await chat({ messages })).content).toMatch(/^one-off sonnet/);
      expect(log().split("using a one-off run").length - 1).toBe(1);
    });
  });
});
