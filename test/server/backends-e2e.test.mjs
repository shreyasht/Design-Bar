// The bridge with Pi and a custom command (stand-ins), and Claude Code's fallback.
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
  const home = mkdtempSync(path.join(os.tmpdir(), "design-bar-e2e-"));
  const configFile = path.join(home, "config.json");
  writeFileSync(configFile, JSON.stringify(config));
  const port = 30000 + Math.floor(Math.random() * 5000);
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env,
      HOME: home,
      PORT: String(port),
      DESIGN_BAR_CONFIG: configFile,
      CLAUDE_BIN: path.join(FIXTURES, "fake-claude.mjs"),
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

describe("Pi backend", () => {
  it("runs pi --print with the system prompt file and the chosen model", async () => {
    await withServer({ ai: { backend: "pi", pi: { command: path.join(FIXTURES, "fake-pi.mjs") } } }, {}, async (chat) => {
      expect((await chat({ messages })).content).toBe("pi model=none system=Be brief p stdin=5 last=Follow");
      expect((await chat({ role: "judge", aiModel: "openai/gpt-x", messages })).content).toContain("model=openai/gpt-x");
      // Pi takes text only: a picture is left out and the prompt still goes through unchanged.
      const picture = { mediaType: "image/png", data: "iVBORw0KGgo=" };
      expect((await chat({ role: "judge", messages, picture })).content).toBe("pi model=none system=Be brief p stdin=5 last=Follow");
    });
  });
});

describe("custom command backend", () => {
  it("reads the reply from {output_file}", async () => {
    const config = {
      ai: {
        backend: "custom",
        judgeModel: "big",
        custom: { label: "Tool", command: path.join(FIXTURES, "fake-pi.mjs"), args: ["--out", "{output_file}"], modelArgs: ["--model", "{model}"] },
      },
    };
    await withServer(config, {}, async (chat, log) => {
      const reply = (await chat({ role: "judge", messages })).content;
      expect(reply).toMatch(/^pi model=big system= stdin=\d+/);
      expect(reply).not.toContain("noise");
      expect(log()).toContain("AI: Tool");
    });
  });

  it("refuses to start with a broken config", () => {
    const home = mkdtempSync(path.join(os.tmpdir(), "design-bar-bad-"));
    const configFile = path.join(home, "config.json");
    writeFileSync(configFile, JSON.stringify({ ai: { backend: "nope" } }));
    let message = "";
    try {
      execFileSync(process.execPath, [SERVER], { env: { ...process.env, HOME: home, DESIGN_BAR_CONFIG: configFile }, encoding: "utf8", stdio: "pipe" });
    } catch (err) {
      message = String(err.stderr);
    }
    expect(message).toContain('Unknown AI backend "nope"');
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
