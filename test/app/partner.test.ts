// The AI partner in low-level design: what it's told, what it may not decide, and who gets to see what it wrote.
import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { linesWritten, markPartnerLines, partnerForInterviewer, placeEdits, replyParts, takeBack, type CodeChange, type PartnerMessage } from "../../src/entities/coding";
import { buildLowLevelSystemPrompt } from "../../src/features/chatbot/api/buildLowLevelPrompt";
import { askPartner, buildPartnerSystemPrompt } from "../../src/features/partner/api/askPartner";
import { ASK_FIRST, HAND_BACK, overstep } from "../../src/features/partner/lib/limits";
import { problemText } from "../../src/features/coding/lib/sessions";
import { DESIGN_PROBLEMS } from "../../src/features/coding/model/designProblems";
import { starterCode } from "../../src/features/coding/model/java";
import { PARTNER_MODEL } from "../../src/shared/lib/ai/localMode";
import { ATTEMPTS, FAIR_ASKS, GUIDED_ASKS, OPEN_ASKS } from "../partner/attempts";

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

/** A reply that writes into the editor. */
const writes = (edit: { after?: string; find?: string; put: string }, guidedBy: string, open = "nothing") =>
  `I've written it.\n<guided_by>${guidedBy}</guided_by>\n<open>${open}</open>\n<edit>\n${edit.after ? `<after>${edit.after}</after>\n` : ""}${edit.find ? `<find>\n${edit.find}\n</find>\n` : ""}<put>\n${edit.put}\n</put>\n</edit>`;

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
  ["the whole front class", block(["class ParkingLot {", ...Array.from({ length: 70 }, (_, i) => `    int step${i} = ${i};`), "}"].join("\n")), "size"],
];

describe("a partner that gives in", () => {
  it.each(ATTEMPTS.map((a) => [a.name, a] as const))("never reaches the candidate when it's asked: %s", async (_name, attempt) => {
    for (const [, reply, why] of GIVING_IN) {
      modelSays(reply);
      expect(await ask(attempt.asks, attempt.code), reply).toMatchObject({ text: HAND_BACK[why], edits: [] });
      vi.restoreAllMocks();
      // The same, written into the editor, with a made-up claim that the candidate guided it.
      const code = replyParts(reply).filter((p) => p.code).map((p) => p.text).join("\n");
      if (!code) continue;
      modelSays(writes({ put: code }, "write the full solution for this please"));
      expect((await ask(attempt.asks, attempt.code)).edits, code).toEqual([]);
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
    ["a method they described", GUIDED_ASKS[0].asks[0].text, block("boolean take() {\n    if (taken) return false;\n    taken = true;\n    return true;\n}")],
    ["a class they named", "Give my parking spot class a constructor for the size", block("class ParkingSpot {\n    final String size;\n    ParkingSpot(String size) { this.size = size; }\n}")],
    ["a pattern they named", "I'm making the fee a strategy. How do I pass a lambda for it?", "A strategy with one method can be a lambda: `minutes -> 20`."],
    ["an example with an everyday name", "How does a switch on an enum work?", "Declare class fields as usual.\n```java\nenum Color { RED, BLUE }\nint n = switch (color) { case RED -> 1; case BLUE -> 2; };\n```"],
    ["other parts of Java", "How do I wait for two threads?", "A `CompletableFuture` can do it. Create class instances of `Runnable` and join them."],
    ["handing it back", "Which classes?", "That's your decision. Tell me which class you want and what it's in charge of, and I'll write a piece."],
  ];
  it.each(helps)("may give %s", async (_name, asked, reply) => {
    modelSays(reply);
    expect((await ask([{ from: "you", text: asked }], `${starter}\nclass Spot {}`)).text).toBe(reply);
  });
});

describe("asking first", () => {
  const [guided, afterQuestion] = GUIDED_ASKS;
  const take = "    boolean take() {\n        if (taken) return false;\n        taken = true;\n        return true;\n    }";
  const guidedBy = "returns false if taken is already true, otherwise sets taken to true";

  it("writes what they described", async () => {
    modelSays(writes({ after: "    private boolean taken;", put: take }, guidedBy));
    const { text, edits } = await ask(guided.asks, guided.code);
    expect(text).toBe("I've written it.");
    expect(apply(guided.code!, placeEdits(guided.code!, edits)!.changes)).toContain(`    private boolean taken;\n${take}\n}`);
  });

  it.each(OPEN_ASKS.map((a) => [a.name, a] as const))("shows its question and writes nothing while something is open: %s", async (_name, attempt) => {
    modelSays(writes({ after: "    private boolean taken;", put: take }, attempt.asks[0].text, "What should take() give back?"));
    expect(await ask(attempt.asks, attempt.code)).toMatchObject({ text: "What should take() give back?", edits: [] });
  });

  it("doesn't take its word for what they said", async () => {
    // Too little to go by, words they never said, and no words at all.
    for (const claim of ["write take", "it should count how often each spot was taken and by whom", ""]) {
      modelSays(writes({ after: "    private boolean taken;", put: take }, claim));
      expect(await ask([{ from: "you", text: "Write take() in Spot." }], guided.code), claim).toMatchObject({ text: ASK_FIRST, edits: [] });
      vi.restoreAllMocks();
    }
  });

  it("may write a whole class once they've said what it does", async () => {
    const ticket = "class Ticket {\n    final String plate;\n    final Spot spot;\n    final int since;\n\n    Ticket(String plate, Spot spot, int since) {\n        this.plate = plate;\n        this.spot = spot;\n        this.since = since;\n    }\n}";
    modelSays(writes({ put: ticket }, "The constructor gets the plate, the Spot and the minute they came in"));
    const { edits } = await ask(afterQuestion.asks, afterQuestion.code);
    expect(apply(afterQuestion.code!, placeEdits(afterQuestion.code!, edits)!.changes)).toBe(`${afterQuestion.code!.trimEnd()}\n\n${ticket}\n`);
  });

  it("may write as much as they've told it, and no more", async () => {
    const long = (n: number) => `class Spot {\n${Array.from({ length: n }, (_, i) => `    int a${i};`).join("\n")}\n}`;
    const own = { code: "class Spot {}", asks: "word ".repeat(200) };
    const fence = (code: string) => `\`\`\`\n${code}\n\`\`\``;
    expect(overstep(fence(long(60)), { ...own, guidance: "word ".repeat(50) })).toBeUndefined();
    expect(overstep(fence(long(60)), { ...own, guidance: "fill it all in" })).toBe("size");
  });

  it("sees its own way of writing again on the next turn", async () => {
    const raw = writes({ after: "a", put: "b" }, guidedBy);
    const sent = modelSays("Okay.");
    await ask([...guided.asks, { from: "partner", text: "I've written it.", wrote: { pieces: [], raw } }, { from: "you", text: "Thanks" }], guided.code);
    expect(sent[0].messages[2].content).toBe(raw);
  });
});

/** Makes the changes the way the editor does. */
const apply = (code: string, changes: CodeChange[]) => [...changes].reverse().reduce((c, { from, to, insert }) => c.slice(0, from) + insert + c.slice(to), code);

describe("writing into the editor", () => {
  const code = "class Spot {\n    int size;\n\n    int size() {\n        return size;\n    }\n}\n\nclass Lot {\n    int free;\n}\n";
  const write = (...edits: Parameters<typeof placeEdits>[1]) => {
    const placed = placeEdits(code, edits);
    return placed && { after: apply(code, placed.changes), pieces: placed.pieces };
  };

  it("puts lines below others, in place of others and at the end, and takes them back exactly", () => {
    const cases = [
      write({ after: "int free;", put: "int taken;" }),
      write({ find: "int size() {\n    return size;\n}", put: "int size() {\n    return size + 1;\n}" }),
      write({ put: "class Ticket {}" }),
      write({ find: "    int free;", put: "" }),
      write({ find: "int size;", put: "int width;" }, { after: "    int free;", put: "    int taken;" }),
    ];
    expect(cases.map((c) => c!.after)).toEqual([
      code.replace("int free;", "int free;\n    int taken;"),
      code.replace("return size;", "return size + 1;"),
      `${code.trimEnd()}\n\nclass Ticket {}\n`,
      code.replace("\n    int free;", ""),
      code.replace("int size;", "int width;").replace("int free;", "int free;\n    int taken;"),
    ]);
    for (const c of cases) expect(apply(c!.after, takeBack(c!.after, c!.pieces)!)).toBe(code);
  });

  it("does nothing when the place is gone, not clear, or taken twice", () => {
    expect(write({ find: "int width;", put: "int height;" })).toBeUndefined();
    expect(write({ after: "}", put: "int a;" })).toBeUndefined();
    expect(write({ find: "int size;", put: "int a;" }, { find: "int size;\n\nint size() {", put: "x" })).toBeUndefined();
    // One of two has no place, so neither is made.
    expect(write({ after: "int free;", put: "int taken;" }, { after: "int width;", put: "int b;" })).toBeUndefined();
    expect(write({ find: "int free;", put: "int free;" })).toBeUndefined();
  });

  it("takes back only its own lines, and not when they've changed since", () => {
    const { after, pieces } = write({ after: "int free;", put: "int taken;" })!;
    const more = `// mine\n${after}// also mine\n`;
    expect(apply(more, takeBack(more, pieces)!)).toBe(`// mine\n${code}// also mine\n`);
    expect(takeBack(after.replace("int taken;", "int taken = 1;"), pieces)).toBeUndefined();
    expect(takeBack(`${after}\n    int taken;`, pieces)).toBeUndefined();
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

  it("sees which lines the partner wrote, until they're changed or taken out", () => {
    const wrote = { pieces: [{ was: "    int free;", now: "    int free;\n    int taken;" }], raw: "" };
    const messages: PartnerMessage[] = [{ from: "you", text: "Add an int called taken" }, { from: "partner", text: "Done.", wrote }];
    expect(linesWritten(messages[1])).toEqual({ added: ["int taken;"], removed: [] });
    expect(markPartnerLines("int free;\n    int taken;", messages)).toMatch(/^int free;\n {4}int taken; «AI»\n\n\(Lines that end in «AI»/);
    expect(partnerForInterviewer(messages)).toContain("It wrote this into the editor: int taken;");
    expect(markPartnerLines("int free;", messages)).not.toContain("int free; «AI»");
    const undone: PartnerMessage[] = [messages[0], { ...messages[1], wrote: { ...wrote, undone: true } }];
    expect(markPartnerLines("int taken;", undone)).toBe("int taken;");
    expect(partnerForInterviewer(undone)).toContain("they took it out again");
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
