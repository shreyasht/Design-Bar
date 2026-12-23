import { describe, expect, it } from "vitest";
import { PI_PRESET, buildCliInvocation, buildPrompt, isSafeModel, modelFor, resolveBackend } from "../../server/ai-backends.mjs";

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
      defaults: { interviewer: "sonnet", judge: "opus" },
      spec: null,
    });
  });

  it("takes models from the config and CLAUDE_MODEL from the environment", () => {
    expect(resolveBackend({ ai: { judgeModel: "haiku" } }).defaults).toEqual({ interviewer: "sonnet", judge: "haiku" });
    expect(resolveBackend({}, { CLAUDE_MODEL: "haiku" }).defaults).toEqual({ interviewer: "haiku", judge: "haiku" });
  });

  it("uses the Pi preset, which can be overridden", () => {
    const pi = resolveBackend({ ai: { backend: "pi" } });
    expect(pi.spec.command).toBe("pi");
    expect(pi.spec.args).toEqual(PI_PRESET.args);
    expect(pi.defaults).toEqual({ interviewer: "", judge: "" });
    const custom = resolveBackend({ ai: { backend: "pi", pi: { command: "/opt/pi", args: ["-p"] } } });
    expect(custom.spec).toMatchObject({ command: "/opt/pi", args: ["-p"], modelArgs: PI_PRESET.modelArgs });
  });

  it("lets the environment pick the backend", () => {
    expect(resolveBackend({}, { DESIGN_BAR_BACKEND: "PI" }).name).toBe("pi");
  });

  it.each([
    [{ ai: { backend: "gpt" } }, /Unknown AI backend/],
    [{ ai: { backend: "custom" } }, /needs "ai.custom.command"/],
    [{ ai: { backend: "custom", custom: { command: "x", args: [1] } } }, /lists of strings/],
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

describe("buildCliInvocation", () => {
  const files = { systemFile: "/t/sys.txt", outputFile: "/t/out.txt", platform: "linux" };

  it("builds Pi's command with the model before the message", () => {
    const call = buildCliInvocation(PI_PRESET, { model: "m1", system: "S", prompt: "P", ...files });
    const i = call.args.indexOf("--model");
    expect(call.args[i + 1]).toBe("m1");
    expect(i).toBeLessThan(call.args.length - 1);
    expect(call.args).toContain("/t/sys.txt");
    expect(call.input).toBe("P");
    expect(call.usesSystemFile).toBe(true);
  });

  it("leaves model flags out when no model is set", () => {
    const call = buildCliInvocation(PI_PRESET, { system: "S", prompt: "P", ...files });
    expect(call.args).not.toContain("--model");
    expect(call.args).not.toContain("{model_args}");
  });

  it("puts the system prompt in the prompt when there is no system file", () => {
    const spec = { command: "tool", args: ["--out", "{output_file}"], modelArgs: ["-m", "{model}"] };
    const call = buildCliInvocation(spec, { model: "x", system: "S", prompt: "P", ...files });
    expect(call.input).toBe("<instructions>\nS\n</instructions>\n\nP");
    expect(call.args).toEqual(["--out", "/t/out.txt", "-m", "x"]);
    expect(call.usesOutputFile).toBe(true);
  });

  it("passes the prompt as an argument when asked, but not on Windows", () => {
    const spec = { command: "tool", args: ["run", "{prompt}"], modelArgs: [] };
    const call = buildCliInvocation(spec, { prompt: "P", ...files });
    expect(call.args).toEqual(["run", "P"]);
    expect(call.input).toBe("");
    expect(() => buildCliInvocation(spec, { prompt: "P", ...files, platform: "win32" })).toThrow(/stdin/);
  });
});

describe("modelFor", () => {
  const backend = resolveBackend();
  it("prefers a valid requested model, else the role default", () => {
    expect(modelFor(backend, "judge", "haiku")).toBe("haiku");
    expect(modelFor(backend, "judge", "-x")).toBe("opus");
    expect(modelFor(backend, "interviewer", "")).toBe("sonnet");
  });
});
