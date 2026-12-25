// Talking to Codex, with a stand-in for `codex app-server`. The real one is tried in test/codex-check.mjs.
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FAKE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "fake-codex.mjs");
let codex;
let logFile;

beforeEach(async () => {
  logFile = path.join(mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-codex-test-")), "log");
  vi.stubEnv("CODEX_BIN", FAKE);
  vi.stubEnv("FAKE_CODEX_LOG", logFile);
  vi.resetModules();
  codex = await import("../../server/codex.mjs");
});
afterEach(() => {
  codex.stopCodex();
  vi.unstubAllEnvs();
});

const sent = (method) =>
  readFileSync(logFile, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l))
    .filter((l) => l.method === method)
    .map((l) => l.params);
const texts = () => sent("turn/start").map((p) => p.input.find((i) => i.type === "text").text);

const system = { role: "system", content: "You are Hobbs" };
const user = (content) => ({ role: "user", content });
const assistant = (content) => ({ role: "assistant", content });
const now = (content) => ({ role: "system", content });
const ask = (messages, options) => codex.askCodex(messages, { model: "sol", timeoutMs: 5000, ...options });

describe("a reply from Codex", () => {
  it("streams in pieces, without Codex's remarks about its own work, and counts what it read", async () => {
    const pieces = [];
    const onUsage = vi.fn();
    const reply = await ask([system, user("Hi")], { onDelta: (d) => pieces.push(d), onUsage });
    expect(reply).toBe("Reply 1 from gpt-6.2-sol (low).");
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join("")).toBe(reply);
    expect(onUsage).toHaveBeenCalledWith({ input: 100, reused: 80, output: 5 });
  });

  it("keeps your own Codex settings, tools and history out of it", async () => {
    await ask([system, user("Hi")]);
    expect(sent("thread/start")[0]).toMatchObject({
      ephemeral: true,
      isolatedDynamicTools: true,
      dynamicTools: [],
      environments: [],
      sandbox: "read-only",
      approvalPolicy: "never",
      developerInstructions: "You are Hobbs",
    });
  });

  it("gives the judge the picture and more thought, each run in a thread of its own", async () => {
    const picture = { mediaType: "image/png", data: "iVBORw0KGgo=" };
    const run = () => ask([system, user("Judge this")], { model: "astra", judge: true, picture });
    expect(await Promise.all([run(), run(), run()])).toEqual(Array(3).fill("Reply 1 from gpt-6.3-astra (medium). Saw data:image/png."));
  });

  it("passes on what Codex says went wrong, and works again after", async () => {
    await expect(ask([system, user("use up the plan")])).rejects.toThrow("You've hit your usage limit.");
    expect(await ask([system, user("Hi")])).toContain("Reply 1");
  });
});

describe("an interview", () => {
  it("stays in one thread and sends only what's new", async () => {
    const first = await ask([system, user("Hi"), now("Clock: 1")]);
    expect(await ask([system, user("Hi"), assistant(first), user("A queue"), now("Clock: 2")])).toContain("Reply 2");
    expect(sent("thread/start")).toHaveLength(1);
    expect(texts()).toEqual(["Here is the conversation so far:\n\nUser: Hi\n\nClock: 1", "User: A queue\n\nClock: 2"]);
  });

  it("goes on in that thread when you talk over a reply, and says what you said in full", async () => {
    await ask([system, user("Hi"), now("Clock: 1")]);
    const talkOver = new AbortController();
    const history = [system, user("Hi"), assistant("Reply 1"), user("write forever")];
    const dropped = ask([...history, now("Clock: 2")], { signal: talkOver.signal, onDelta: () => talkOver.abort() });
    await expect(dropped).rejects.toThrow("Cancelled");
    expect(sent("turn/interrupt")).toHaveLength(1);
    await ask([...history.slice(0, -1), user("Write forever, or stop."), now("Clock: 3")]);
    expect(sent("thread/start")).toHaveLength(1);
    // You cut his first reply short, so what you heard of it is sent.
    expect(texts()[1]).toBe("Assistant: Reply 1\n\nUser: write forever\n\nClock: 2");
    expect(texts()[2]).toBe(
      "(This replaces the last message and your reply to it, which nobody heard.)\n\nUser: Write forever, or stop.\n\nClock: 3",
    );
  });

  it("starts a new thread for another interview", async () => {
    await ask([system, user("Hi"), now("Clock: 1")]);
    await ask([system, user("Hello"), assistant("Reply"), user("Other"), now("Clock: 1")]);
    expect(sent("thread/start")).toHaveLength(2);
    expect(texts()[1]).toContain("User: Hello\n\nAssistant: Reply\n\nUser: Other");
  });
});

describe("codexStatus", () => {
  const defaults = { interviewer: "sol", judge: "astra", partner: "luna" };
  it("names the models it will use", async () => {
    expect(await codex.codexStatus(defaults)).toEqual({
      ok: true,
      detail: "Codex 0.180.0, signed in (interviewer gpt-6.2-sol, judge gpt-6.3-astra, AI partner gpt-6-luna)",
    });
  });
  it.each([
    [{ FAKE_CODEX_SIGNED_OUT: "1" }, /isn't signed in/],
    [{ FAKE_CODEX_VERSION: "0.178.0" }, /0\.178\.0 is too old.*codex update/],
  ])("says what's wrong", async (env, message) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const { ok, detail } = await codex.codexStatus(defaults);
    expect(ok).toBe(false);
    expect(detail).toMatch(message);
  });
  it("says so when there's no Codex", async () => {
    vi.stubEnv("CODEX_BIN", "no-such-codex");
    vi.resetModules();
    codex = await import("../../server/codex.mjs");
    expect(await codex.codexStatus(defaults)).toEqual({ ok: false, detail: expect.stringContaining("no-such-codex") });
  });
});

describe("the AI partner", () => {
  it("stops when Codex switches to another model", async () => {
    await expect(ask([system, user("send me elsewhere")], { model: "luna", only: "luna" })).rejects.toThrow("switched to gpt-6.3-astra");
  });

  it("is in the setup's report when there's no model for it", async () => {
    vi.stubEnv("FAKE_CODEX_NO_LUNA", "1");
    vi.resetModules();
    codex = await import("../../server/codex.mjs");
    expect(await codex.codexStatus({ interviewer: "sol", judge: "astra", partner: "luna" })).toMatchObject({ ok: true, detail: expect.stringContaining("AI partner none, because your account has no luna") });
  });
});

describe("pickCodexModel", () => {
  const models = [{ model: "gpt-6.3-astra", isDefault: true }, { model: "gpt-6.2-sol" }, { model: "gpt-6.1-sol" }];
  it.each([
    ["sol", "gpt-6.2-sol"],
    ["Astra", "gpt-6.3-astra"],
    ["gpt-6.1-sol", "gpt-6.1-sol"],
    ["luna", "gpt-6.3-astra"], // not in this account: Codex's own default
  ])("%s means %s", (wanted, model) => expect(codex.pickCodexModel(wanted, models)).toBe(model));
});
