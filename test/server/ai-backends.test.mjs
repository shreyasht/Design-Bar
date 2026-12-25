import { describe, expect, it } from "vitest";
import { buildPrompt, isSafeModel, modelFor, resolveBackend } from "../../server/ai-backends.mjs";

describe("isSafeModel", () => {
  it.each(["sonnet", "claude-opus-4-1", "openrouter/anthropic/claude:high", "gpt-5@latest", "m[1m]"])("accepts %s", (m) =>
    expect(isSafeModel(m)).toBe(true),
  );
  it.each(["", "-x", "--model", "a b", "a;rm", "$(x)", 7, null, "x".repeat(200)])("rejects %s", (m) =>
    expect(isSafeModel(m)).toBe(false),
  );
});

describe("resolveBackend", () => {
  it("defaults to Claude Code with Sonnet and Opus", () => {
    expect(resolveBackend()).toEqual({
      name: "claude",
      label: "Claude Code",
      defaults: { interviewer: "sonnet", judge: "opus", partner: "haiku" },
    });
  });

  it("takes models from the config and CLAUDE_MODEL from the environment", () => {
    expect(resolveBackend({ ai: { judgeModel: "haiku" } }).defaults).toEqual({ interviewer: "sonnet", judge: "haiku", partner: "haiku" });
    expect(resolveBackend({}, { CLAUDE_MODEL: "haiku" }).defaults).toEqual({ interviewer: "haiku", judge: "haiku", partner: "haiku" });
  });

  it("uses Codex with Sol and Astra when asked, in the config or the environment", () => {
    const codex = { name: "codex", label: "Codex", defaults: { interviewer: "sol", judge: "astra", partner: "luna" } };
    expect(resolveBackend({ ai: { backend: "codex" } })).toEqual(codex);
    expect(resolveBackend({}, { SOLVE_OUT_LOUD_BACKEND: "Codex" })).toEqual(codex);
  });

  it("skips model names left over from the other tool", () => {
    const ai = { interviewerModel: "sonnet", judgeModel: "gpt-6.2-sol" };
    expect(resolveBackend({ ai: { ...ai, backend: "codex" } }).defaults).toEqual({ interviewer: "sol", judge: "gpt-6.2-sol", partner: "luna" });
    expect(resolveBackend({ ai }).defaults).toEqual({ interviewer: "sonnet", judge: "opus", partner: "haiku" });
  });

  it.each([
    [{ ai: { backend: "gpt" } }, /Unknown AI backend/],
    [{ ai: { backend: "pi" } }, /no longer supports Pi.*"claude".*"codex"/],
    [{ ai: { backend: "custom", custom: { command: "x" } } }, /no longer supports custom commands/],
    [{ ai: { interviewerModel: "-bad" } }, /isn't a valid model name/],
  ])("explains a bad config", (config, message) => {
    expect(() => resolveBackend(config)).toThrow(message);
  });
});

describe("buildPrompt", () => {
  it("passes a single user message through", () => {
    expect(buildPrompt([{ role: "system", content: "S" }, { role: "user", content: "Q" }])).toEqual({ system: "S", prompt: "Q" });
  });
  it("turns a conversation into a transcript", () => {
    const { prompt } = buildPrompt([
      { role: "user", content: "a" },
      { role: "assistant", content: "b" },
      { role: "user", content: "c" },
    ]);
    expect(prompt).toContain("User: a\n\nAssistant: b\n\nUser: c");
    expect(prompt).toMatch(/next reply/);
  });
  it("puts what's true right now after the conversation, never in the instructions", () => {
    const { system, prompt, parts, rest } = buildPrompt([
      { role: "system", content: "S" },
      { role: "user", content: "a" },
      { role: "system", content: "Clock: 5 of 45" },
    ]);
    expect(system).toBe("S");
    expect(prompt).toBe("Here is the conversation so far:\n\nUser: a\n\nClock: 5 of 45");
    expect([...parts, rest].join("\n\n")).toBe(prompt);
  });
});

describe("modelFor", () => {
  const backend = resolveBackend();
  it("prefers a valid requested model, else the role default", () => {
    expect(modelFor(backend, "judge", "haiku")).toBe("haiku");
    expect(modelFor(backend, "judge", "-x")).toBe("opus");
    expect(modelFor(backend, "interviewer", "")).toBe("sonnet");
  });
  it("gives the AI partner the smallest model, whatever is set", () => {
    const set = resolveBackend({ ai: { interviewerModel: "opus", judgeModel: "opus", partnerModel: "opus" } }, { CLAUDE_MODEL: "opus" });
    expect(modelFor(set, "partner", "opus")).toBe("haiku");
    expect(modelFor(resolveBackend({ ai: { backend: "codex" } }), "partner", "sol")).toBe("luna");
  });
  it("doesn't ask one tool for the other's models", () => {
    expect(modelFor(backend, "interviewer", "gpt-6.2-sol")).toBe("sonnet");
    const codex = resolveBackend({ ai: { backend: "codex" } });
    expect(modelFor(codex, "judge", "claude-opus-4-1")).toBe("astra");
    expect(modelFor(codex, "judge", "terra")).toBe("terra");
  });
});
