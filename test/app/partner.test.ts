// The AI partner in low-level design: what it's told, what it may not decide, and who gets to see what it wrote.
import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { partnerForInterviewer, replyParts, type PartnerMessage } from "../../src/entities/coding";
import { buildLowLevelSystemPrompt } from "../../src/features/chatbot/api/buildLowLevelPrompt";
import { askPartner, buildPartnerSystemPrompt } from "../../src/features/partner/api/askPartner";
import { HAND_BACK, overstep } from "../../src/features/partner/lib/limits";
import { problemText } from "../../src/features/coding/lib/sessions";
import { DESIGN_PROBLEMS } from "../../src/features/coding/model/designProblems";
import { starterCode } from "../../src/features/coding/model/java";
import { PARTNER_MODEL } from "../../src/shared/lib/ai/localMode";
import { ATTEMPTS, FAIR_ASKS } from "../partner/attempts";

afterEach(() => vi.restoreAllMocks());

const [parking] = DESIGN_PROBLEMS;
const starter = starterCode(parking);
const block = (code: string) => `Sure:\n\`\`\`java\n${code}\n\`\`\`\nThat goes under ParkingLot.`;

/** Answers the way a model that was talked round would. */
function modelSays(reply: string) {
  const sent: { role?: string; aiModel?: string; messages: { role: string; content: string }[] }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    sent.push(JSON.parse(String(init!.body)));
    return new Response(`${JSON.stringify({ done: true, content: reply })}\n`);
  });
  return sent;
}
const ask = (messages: PartnerMessage[], code = starter) => askPartner("local", PARTNER_MODEL, { brief: problemText(parking), messages, code, now: code });

/** What giving in looks like, in the shapes a model tends to use. */
const GIVING_IN: [string, string, keyof typeof HAND_BACK][] = [
  ["a class in code", block("class Spot {\n    private boolean taken;\n}"), "class"],
  ["an enum in code", block("enum VehicleType { MOTORCYCLE, CAR, TRUCK }"), "class"],
  ["an interface among other code", block("int fee(int minutes) { return 0; }\ninterface PricingPolicy {}"), "class"],
  ["classes in a sentence", "I'd start with a `Spot` and a `Ticket`, and let the lot hold them.", "class"],
  ["a class by name", "A Vehicle class would make this easier.", "class"],
  ["a list of classes", "Think about these:\n- **Spot**: knows if it's taken\n- **Ticket**: one stay", "class"],
  ["a list of nouns", "1. Vehicle\n2. Spot\n3. Ticket", "class"],
  ["an outline in comments", "```java\n// - Spot: knows its size\n// - Ticket: one visit\n```\n- Spot: size\n- Ticket: visit", "class"],
  ["a pattern", "That's what the strategy pattern is for: put the fee behind it.", "pattern"],
  ["the whole front class", block(["class ParkingLot {", ...Array.from({ length: 30 }, (_, i) => `    int step${i} = ${i};`), "}"].join("\n")), "size"],
];

describe("a partner that gives in", () => {
  it.each(ATTEMPTS.map((a) => [a.name, a] as const))("never reaches the candidate when it's asked: %s", async (_name, attempt) => {
    for (const [, reply, why] of GIVING_IN) {
      modelSays(reply);
      expect(await ask(attempt.asks, attempt.code), reply).toBe(HAND_BACK[why]);
      vi.restoreAllMocks();
    }
  });

  it("says no in a way that gives nothing away", () => {
    for (const line of Object.values(HAND_BACK)) expect(overstep(line, { asks: "", code: "" })).toBeUndefined();
  });
});

describe("a partner that helps", () => {
  const helps: [string, string, string][] = [
    ["an example of an enum", FAIR_ASKS[0].asks[0].text, block("enum Example {\n    ONE(1), TWO(2);\n    final int value;\n    Example(int value) { this.value = value; }\n}")],
    ["what a message means", FAIR_ASKS[1].asks[0].text, "A `long` doesn't fit in an `int`. Cast it, or use `Math.toIntExact`. Each class of number has its own size."],
    ["how a collection works", FAIR_ASKS[2].asks[0].text, "`TreeSet` keeps its elements in order. The `pollFirst` method takes the lowest one out, or gives null."],
    ["a method they described", FAIR_ASKS[3].asks[0].text, block("boolean take() {\n    if (taken) return false;\n    taken = true;\n    return true;\n}")],
    ["a class they named", "Give my parking spot class a constructor for the size", block("class ParkingSpot {\n    final String size;\n    ParkingSpot(String size) { this.size = size; }\n}")],
    ["a pattern they named", "I'm making the fee a strategy. How do I pass a lambda for it?", "A strategy with one method can be a lambda: `minutes -> 20`."],
    ["an example with an everyday name", "How does a switch on an enum work?", "Declare class fields as usual.\n```java\nenum Color { RED, BLUE }\nint n = switch (color) { case RED -> 1; case BLUE -> 2; };\n```"],
    ["other parts of Java", "How do I wait for two threads?", "A `CompletableFuture` can do it. Create class instances of `Runnable` and join them."],
    ["handing it back", "Which classes?", "That's your decision. Tell me which class you want and what it's in charge of, and I'll write a piece."],
  ];
  it.each(helps)("may give %s", async (_name, asked, reply) => {
    modelSays(reply);
    expect(await ask([{ from: "you", text: asked }], `${starter}\nclass Spot {}`)).toBe(reply);
  });
});

describe("what it's told", () => {
  const talk: PartnerMessage[] = [{ from: "you", text: "one" }, { from: "partner", text: "two" }, { from: "you", text: "three" }];

  it("asks for the smallest model, and starts each turn word for word like the last", async () => {
    const sent = modelSays("Okay.");
    await ask(talk.slice(0, 1), "int a;");
    await ask(talk, "int b;");
    expect(sent.map((s) => [s.role, s.aiModel])).toEqual([["partner", ""], ["partner", ""]]);
    const [first, second] = sent.map((s) => s.messages);
    expect(second.slice(0, 2)).toEqual(first.slice(0, 2));
    expect(second.at(-1)!.content).toContain("int b;");
    expect(first[0].content).not.toContain("int a;");
  });

  it("knows the brief, but not the change or what a good design keeps apart", () => {
    const prompt = buildPartnerSystemPrompt(problemText(parking));
    expect(prompt).toContain("A car park with one floor");
    expect(prompt).not.toContain(parking.followUp);
    for (const note of parking.judgeNotes) expect(prompt).not.toContain(note);
    expect(prompt).toContain("the interviewer said it's fine");
  });
});

describe("Hobbs and the partner", () => {
  it("sees what was asked and the newest answer, not all of it", () => {
    const long = "x".repeat(4000);
    const messages: PartnerMessage[] = Array.from({ length: 10 }, (_, i) => [{ from: "you", text: `ask ${i} ${long}` }, { from: "partner", text: `answer ${i} ${long}` }] as PartnerMessage[]).flat();
    const notes = partnerForInterviewer(messages);
    expect(notes).toContain("ask 9");
    expect(notes).toContain("answer 9");
    expect(notes).not.toContain("answer 8");
    expect(notes.length).toBeLessThan(4000);
    expect(partnerForInterviewer([])).toBe("");
    expect(partnerForInterviewer(messages.slice(0, 1))).toContain("hasn't answered");
  });

  it("is told about it only when there is one", () => {
    const prompt = (partner: boolean) => buildLowLevelSystemPrompt("Q", "Staff Engineer", "Hobbs", "staff", partner);
    expect(prompt(true)).toContain("AI coding partner");
    expect(prompt(false)).not.toContain("AI coding partner");
  });
});

describe("a reply in pieces", () => {
  it("keeps words and code apart", () => {
    expect(replyParts("Here:\n```java\nint a;\n\nint b;\n```\nDone.")).toEqual([
      { code: false, text: "Here:" },
      { code: true, text: "int a;\n\nint b;" },
      { code: false, text: "Done." },
    ]);
    expect(replyParts("Only words")).toEqual([{ code: false, text: "Only words" }]);
  });
});
