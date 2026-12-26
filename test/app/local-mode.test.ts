import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { configureLocalModels, chatCompletion, transcribeAudio } from "../../src/shared/lib/ai/localMode";

function ndjson(lines: object[]): Response {
  const body = lines.map((l) => `${JSON.stringify(l)}\n`).join("");
  return new Response(body, { status: 200 });
}

afterEach(() => vi.restoreAllMocks());

describe("local chat", () => {
  it("sends who is asked, and the model set for them", async () => {
    configureLocalModels({ interviewer: "haiku", judge: "" });
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: "hi" })));
    expect(await chatCompletion("interviewer", [{ role: "user", content: "q" }])).toBe("hi");
    expect(JSON.parse(String(spy.mock.calls[0][1]?.body))).toMatchObject({ role: "interviewer", aiModel: "haiku" });
    await chatCompletion("judge", [{ role: "user", content: "q" }]);
    expect(JSON.parse(String(spy.mock.calls[1][1]?.body))).toMatchObject({ role: "judge", aiModel: "" });
  });

  it("streams pieces to onDelta and returns the full reply", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ndjson([{ delta: "Hello " }, { delta: "there." }, { done: true, content: "Hello there." }]));
    const pieces: string[] = [];
    const reply = await chatCompletion("interviewer", [{ role: "user", content: "q" }], { onDelta: (d) => pieces.push(d) });
    expect(pieces).toEqual(["Hello ", "there."]);
    expect(reply).toBe("Hello there.");
  });

  it("surfaces a streamed error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ndjson([{ error: "Claude Code reported an error: limit" }]));
    await expect(chatCompletion("interviewer", [{ role: "user", content: "q" }], { onDelta: () => {} })).rejects.toThrow(/limit/);
  });

  it("explains a server error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("boom", { status: 500 }));
    await expect(chatCompletion("interviewer", [{ role: "user", content: "q" }])).rejects.toThrow(/Local AI server error 500/);
  });
});

describe("local transcription", () => {
  it("marks short voice turns as quick", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ segments: [] })));
    await transcribeAudio(new Blob([new Uint8Array(2000)], { type: "audio/wav" }), { quick: true });
    expect((spy.mock.calls[0][1]?.headers as Record<string, string>)["X-Transcribe-Mode"]).toBe("turn");
  });
});
