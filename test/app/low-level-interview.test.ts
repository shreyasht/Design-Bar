// Everything around a low-level design interview that doesn't need the screen: when the change
// comes, what Hobbs may say, what the recording keeps, and what the judge gets to see.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { isLowLevelDesign, runForInterviewer, runForJudge, runSummary, type CodeRun } from "../../src/entities/coding";
import type { RecordingSession } from "../../src/entities/recording";
import { buildLowLevelSystemPrompt, lowLevelNow } from "../../src/features/chatbot/api/buildLowLevelPrompt";
import { askForDesignNudge } from "../../src/features/chatbot/lib/codeNudge";
import { runTests } from "../../src/features/coding/lib/runTests";
import { changeIsDue, changeText, createCodingSession, problemText, toRecord } from "../../src/features/coding/lib/sessions";
import { DESIGN_PROBLEMS, withChange } from "../../src/features/coding/model/designProblems";
import { PROBLEMS } from "../../src/features/coding/model/problems";
import { buildJudgePrompt, buildStrongAnswerPrompt } from "../../src/features/judge/api/buildJudgePrompt";
import { EvidenceChecker } from "../../src/features/judge/lib/evidence";
import { buildScorecard } from "../../src/features/judge/lib/scorecard";
import { allLines, readInterview } from "../../src/features/judge/lib/timeline";
import { rubricFor } from "../../src/features/judge/model/rubric";
import { overstep } from "../../src/features/partner/lib/limits";
import { targetLevelLabels, type TargetLevel } from "../../src/entities/settings/model/types";
import { CODING_SAMPLES, LOW_LEVEL_SAMPLES, SAMPLES } from "../judge/samples";
// @ts-expect-error plain JavaScript, no types
import { runCode, runInfo } from "../../server/code-runner.mjs";

afterEach(() => vi.restoreAllMocks());

const MIN = 60_000;
const [parking] = DESIGN_PROBLEMS;
const [strong, weak] = LOW_LEVEL_SAMPLES.map((s) => s.session);

describe("when the change comes", () => {
  const at = (minutes: number, solvedAt?: number, limit = 45) =>
    changeIsDue({ elapsedMs: minutes * MIN, leftMs: (limit - minutes) * MIN, baseMs: 45 * MIN, solvedAtMs: solvedAt === undefined ? undefined : solvedAt * MIN });

  it("is soon after everything passed, or around minute 28 either way", () => {
    expect(at(18)).toBe(false);
    expect(at(18, 17.5)).toBe(false);
    expect(at(18, 17)).toBe(true);
    expect(at(27)).toBe(false);
    expect(at(28)).toBe(true);
  });

  it("isn't when there's no time left to build it", () => {
    expect(at(36, 30)).toBe(false);
    expect(at(36, 30, 90)).toBe(true); // time was added
  });
});

describe("Hobbs in a low-level design interview", () => {
  const prompt = buildLowLevelSystemPrompt(problemText(parking), "Engineering Manager", "Hobbs", "em");

  it("knows the brief, and neither the change nor what a good design looks like", () => {
    expect(prompt).toContain("A car park with one floor");
    expect(prompt).not.toContain(parking.followUp);
    expect(prompt).not.toContain(parking.change.statement.split("\n")[0]);
    for (const note of parking.judgeNotes) expect(prompt).not.toContain(note);
    expect(lowLevelNow(undefined, "class ParkingLot {}")).toContain("class ParkingLot {}");
  });

  const nudge = (reply: string, code = "class ParkingLot { int[] spots; }") => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: reply })));
    return askForDesignNudge("local", "fast", {
      question: problemText(parking),
      history: [{ role: "user", text: "A spot knows its size.", timestamp: "", elapsedMs: 0, source: "voice" }],
      look: { canvas: code, before: "" },
      levelLabel: "Engineering Manager",
      interviewerName: "Hobbs",
    });
  };

  it("asks about what he sees, but drops anything that hints at a design", async () => {
    expect(await nudge("NUDGE: I see Spot is gone now. Walk me through what changed.")).toBe("I see Spot is gone now. Walk me through what changed.");
    expect(await nudge("NUDGE: Would a strategy help with the fee?")).toBeUndefined();
    expect(await nudge("NUDGE: Should that be a separate class?")).toBeUndefined();
    expect(await nudge("NUDGE: What does that interface buy you?")).toBeUndefined();
    expect(await nudge("NUDGE: What does that interface buy you?", "interface Pricing {}")).toBe("What does that interface buy you?");
  });
});

describe("the change as a second set of tests", () => {
  it("swaps the examples and hidden tests, and nothing else", () => {
    const changed = withChange(parking)!;
    expect(changed.examples).toBe(parking.change.examples);
    expect(changed.hidden).toBe(parking.change.hidden);
    expect({ ...changed, examples: 0, hidden: 0 }).toEqual({ ...parking, examples: 0, hidden: 0 });
    expect(withChange(PROBLEMS[0])).toBe(PROBLEMS[0]);
    expect(changeText(parking.change, parking)).toContain('leave("KA-02", 130) gives [null, "M1", "L1", 0, 100]');
  });

  it("is told apart from the first tests, and from your own main method, in what a run says", () => {
    const run: CodeRun = { status: "ok", printed: "", ms: 5, of: "change", tests: [{ name: "example 1", group: "example", status: "passed", input: "x", expected: "1", output: "1" }] };
    expect(runSummary(run)).toBe("Tests for the change: 1 of 1 examples passed");
    const own: CodeRun = { status: "ok", printed: "M1\nFULL\n", ms: 5, of: "main", tests: [] };
    expect(runSummary(own)).toBe("Your main method ran to the end");
    for (const text of [runForInterviewer(own), runForJudge(own)]) expect(text).toContain("FULL");
  });
});

describe("a saved low-level design interview", () => {
  it("is its own kind, without the hidden tests in the recording", async () => {
    const created: unknown[] = [];
    window.canvasAPI = { create: async (...args: unknown[]) => (created.push(args), { id: "x" }), save: async () => undefined } as unknown as Window["canvasAPI"];
    expect(await createCodingSession(parking, "staff", "quiet")).toBe("low-level-design");
    expect(await createCodingSession(PROBLEMS[0], "em", "surprise")).toBe("coding");
    expect(created).toEqual([["Parking Lot", "low-level-design", "staff", "quiet"], [PROBLEMS[0].title, "coding", "em", "surprise"]]);

    const record = toRecord(parking, { language: "java", code: "" }, true);
    expect(isLowLevelDesign(record)).toBe(true);
    expect(JSON.stringify(record)).not.toContain("leaving twice");
    expect(JSON.stringify(record)).not.toContain("one minute over the free hour");
    expect(isLowLevelDesign(toRecord(PROBLEMS[0], { language: "java", code: "" }, true))).toBe(false);
  });
});

describe("the judge in a low-level design interview", () => {
  const prompt = (s: RecordingSession) => buildJudgePrompt(s, readInterview(s), [], "em").map((m) => m.content).join("\n");
  const without = (s: RecordingSession): RecordingSession => ({
    ...s,
    events: s.events.filter((e) => e.action !== "interviewer_curveball" && e.action !== "interviewer_pacing"),
    interview: { ...s.interview!, curveball: undefined, nudges: [] },
  });
  const names = (s: RecordingSession) => rubricFor("em", s).map((a) => a.name);

  it("splits it into the phases of this round", () => {
    const interview = readInterview(strong);
    expect(interview.phases.map((p) => p.title)).toEqual(["Scope", "Class design", "Building the core", "The change", "Wrap-up"]);
    expect(allLines(interview).find((l) => l.who === "Interviewer (change)")).toBeTruthy();
    expect(readInterview(without(strong)).phases.map((p) => p.title)).not.toContain("The change");
  });

  it("scores the design itself, and only what came up", () => {
    expect(names(strong)).toEqual(expect.arrayContaining(["Classes & Responsibilities", "Boundaries", "Taking the Change", "Two at Once"]));
    expect(names(strong)).not.toContain("Correctness");
    expect(names(without(strong))).not.toContain("Taking the Change");
    expect(names(without(strong))).not.toContain("Two at Once");
    expect(names(CODING_SAMPLES[0].session)).toContain("Correctness");
    expect(names(SAMPLES[0].session)).toContain("High-Level Architecture");
    for (const level of Object.keys(targetLevelLabels) as TargetLevel[]) for (const area of rubricFor(level, strong)) expect(typeof area.bar === "string" ? area.bar : area.bar[level], `${area.name} ${level}`).toBeTruthy();
  });

  it("knows that passing tests don't prove a design, and that failing right after the change is normal", () => {
    expect(prompt(weak)).toContain("passing tests say nothing about the classes");
    expect(prompt(weak)).toContain("expected to fail at first");
    expect(prompt(weak)).toContain("The first 60 minutes are free");
    expect(prompt(without(weak))).not.toContain("The first 60 minutes are free");
    expect(prompt(without(weak))).toContain("ended before a change");
  });

  it("gets our notes only for the list of what a strong answer covers", () => {
    const [note] = parking.judgeNotes;
    const list = buildStrongAnswerPrompt(strong.question!, "em", strong.coding).map((m) => m.content).join("\n");
    expect(list).toContain(note);
    expect(list).toContain("The first 60 minutes are free");
    expect(prompt(strong)).not.toContain(note);
  });

  it("sees what was asked of the AI partner, and takes none of its words for the candidate's", () => {
    const lines = allLines(readInterview(strong));
    expect(lines.find((l) => l.who === "Candidate to AI partner")).toMatchObject({ source: "candidate" });
    const reply = lines.find((l) => l.who === "AI partner" && l.text.includes("enum Example"))!;
    expect(reply.text).toContain(" | ");
    // "field and a constructor" were its words, "round up" was the candidate's.
    const check = new EvidenceChecker(readInterview(strong));
    expect(check.neverMentioned(["field and a constructor"])).toBe(true);
    expect(check.neverMentioned(["round up"])).toBe(false);
    expect(check.check({ note: "It gets the rounding wrong.", quote: "Math.max(1, minutes / 60)" })).toMatchObject({ source: "partner" });
  });

  it("is told which code came straight from the partner", () => {
    const changes = (s: RecordingSession) => allLines(readInterview(s)).filter((l) => l.ref.startsWith("L") && /^wrote|^took out/.test(l.text)).map((l) => [l.who, l.text]);
    expect(changes(weak).map(([who]) => who)).toEqual(["Code", "Code", "AI partner, in the code"]);
    // Its wrong line went in, and the candidate's own change took it out again.
    expect(changes(strong)[2]).toEqual(["AI partner, in the code", "wrote return Math.max(1, minutes / 60) * perHour;; and took out return 0;"]);
    expect(changes(strong)[3][0]).toBe("Code");
    expect(changes(strong)[3][1]).toContain("took out return Math.max(1, minutes / 60) * perHour;");
    // In the final code, only the lines that still stand as it wrote them are marked.
    expect(prompt(weak)).toMatch(/\[C\d+ AI partner\] +if \(minutes <= 60\) return 0;/);
    expect(prompt(weak).match(/^\[C\d+ AI partner\]/gm)).toHaveLength(2);
    expect(prompt(strong)).not.toMatch(/^\[C\d+ AI partner\]/m);
    // Code that was only shown and then copied over is told apart too.
    const copied: RecordingSession = { ...weak, events: weak.events.map((e) => (e.by === "partner" ? { ...e, by: undefined } : e.summary === "The new prices are in leave." ? { ...e, summary: "Here:\n```java\nif (minutes <= 60) return 0;\n```" } : e)) };
    expect(changes(copied)[2][0]).toBe("Code (1 of 2 written lines just as the AI partner gave them)");
  });

  it("scores the work with the partner only when there was some", () => {
    const area = "Directing the AI Partner";
    const alone: RecordingSession = { ...strong, events: strong.events.filter((e) => !e.action.startsWith("partner_")) };
    const none: RecordingSession = { ...alone, coding: { ...alone.coding!, partner: undefined } };
    expect(names(strong)).toContain(area);
    expect(prompt(strong)).toContain("a reply that hands one back means they had asked for it");
    for (const s of [alone, none]) {
      expect(names(s)).not.toContain(area);
      expect(prompt(s)).not.toContain("About the AI partner");
    }
    expect(prompt(alone)).toContain("not used; that counts neither for nor against them");
    expect(prompt(none)).toContain("not part of this interview");
    expect(names(CODING_SAMPLES[0].session)).not.toContain(area);
    expect(prompt(CODING_SAMPLES[0].session)).not.toContain("AI partner");
  });

  it("only has answers in the samples that the partner may really give", () => {
    for (const session of [strong, weak]) {
      const asks: string[] = [];
      let code = session.coding!.startCode;
      for (const e of session.events) {
        if (e.code !== undefined) code = e.code;
        if (e.action === "partner_asked") asks.push(e.summary);
        if (e.action === "partner_replied") expect(overstep(e.summary, { asks: asks.join("\n"), code }), e.summary).toBeUndefined();
      }
    }
  });

  it("lists on the scorecard what they asked it", () => {
    const card = buildScorecard(weak, { overallScore: 2, dimensions: [] } as unknown as Parameters<typeof buildScorecard>[1], "Parking Lot");
    expect(card).toContain("You asked your AI partner 5 things:");
    expect(card).toContain("- (03:00) Write the full parking lot in Java with good design patterns.");
  });

  it("puts the change on the scorecard", () => {
    const card = buildScorecard(strong, { overallScore: 4, dimensions: [] } as unknown as Parameters<typeof buildScorecard>[1], "Parking Lot");
    expect(card).toContain("low-level design (Java)");
    expect(card).toContain("**Change:**");
    expect(card).toContain("## The change");
    expect(card).not.toContain(parking.judgeNotes[0]);
  });
});

describe.runIf(runInfo().languages.java.ok)("the sample interviews with real Java", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) =>
      new Response(JSON.stringify(String(url).includes("backup") ? { ok: true } : await runCode(JSON.parse(String(init!.body))))),
    );
  });

  it.each([["strong", strong], ["weak", weak]] as const)("the runs in the %s one are what its code really does", async (_name, session) => {
    let code = "";
    for (const event of session.events) {
      if (event.code !== undefined) code = event.code;
      if (event.run) {
        const real = await runTests(event.run.of === "change" ? withChange(parking)! : parking, "java", code, { of: event.run.of });
        const failed = (run: CodeRun) => run.tests.filter((t) => t.status !== "passed").map((t) => [t.name, t.expected, t.output]);
        expect(failed(event.run)).toEqual(failed(real));
        expect(runSummary(event.run)).toBe(runSummary(real));
      }
    }
  });
});
