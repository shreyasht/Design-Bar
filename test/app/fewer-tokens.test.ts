// Hobbs's prompts have to start word for word the same from one turn to the next, or the
// AI reads the whole interview again every time (see "Using fewer tokens" in docs/ARCHITECTURE.md).
import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import type { ChatbotMessage } from "../../src/entities/chatbot";
import { askForNudge } from "../../src/features/chatbot/lib/canvasNudge";
import { askForCodeNudge, askForDesignNudge } from "../../src/features/chatbot/lib/codeNudge";
import { askChatbot } from "../../src/features/chatbot/lib/runChatbot";

type Sent = { role: string; content: string }[];

const sent: Sent[] = [];
function answer(content: string): void {
  sent.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)).messages);
    return new Response(JSON.stringify({ content }));
  });
}
afterEach(() => vi.restoreAllMocks());

/** `turns` answers from you, each with a reply, all different. */
const talk = (turns: number) =>
  Array.from({ length: turns }, (_, i) => [
    { role: "user", text: `Answer ${i}: we agreed on ${100 + i} million users.` },
    { role: "assistant", text: `Okay ${i}. What breaks first?` },
  ]).flat() as ChatbotMessage[];
const clock = (minutes: number) => ({ elapsedMs: minutes * 60_000, limitMs: 45 * 60_000, extensions: 0, maxExtensions: 2 });

const kinds = [
  ["design", undefined],
  ["coding", { kind: "coding", level: "em" }],
  ["low-level design", { kind: "low-level-design", level: "em" }],
] as const;

describe.each(kinds)("a %s interview", (_name, round) => {
  const turn = (history: ChatbotMessage[], words: string, minutes: number, work: string) =>
    askChatbot("local", "fast", "Design a shop.", history, words, clock(minutes), "Staff Engineer", "Hobbs", undefined, work, round);

  it("starts every turn with all of the turn before, though the clock and your work have changed", async () => {
    answer("Okay 7. What breaks first?");
    const history = talk(8);
    await turn(history.slice(0, 14), history[14].text, 20, "- App -> Orders");
    await turn(history, "And now this.", 31, "- App -> Orders -> Billing");
    const [before, after] = sent;
    expect(after.slice(0, before.length - 1)).toEqual(before.slice(0, -1));
    // What changed comes last.
    expect(before.at(-1)!.content).toContain("20 of 45 minutes");
    expect(after.at(-1)!.content).toContain("31 of 45 minutes");
    expect(after.at(-1)!.content).toContain("- App -> Orders -> Billing");
  });

  it("still gets every word of a long interview, from the first answer on", async () => {
    answer("Okay.");
    const history = talk(120);
    await turn(history, "Done.", 44, "");
    expect(sent[0].slice(1, -2).map((m) => m.content)).toEqual(history.map((m) => m.text));
  });
});

describe.each([
  ["canvas", askForNudge],
  ["code", askForCodeNudge],
  ["design", askForDesignNudge],
])("a look at the %s", (_name, ask) => {
  it("starts like the look before", async () => {
    answer("QUIET");
    const look = (turns: number, canvas: string) =>
      ask("local", "fast", { question: "Design a shop.", history: talk(turns), look: { before: "", canvas }, levelLabel: "Staff Engineer", interviewerName: "Hobbs" });
    await look(3, "- App -> Orders");
    await look(6, "- App -> Billing");
    const [before, after] = sent;
    expect(after.slice(0, before.length - 1)).toEqual(before.slice(0, -1));
    expect(after.at(-1)!.content).toContain("- App -> Billing");
  });
});
