import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { runForInterviewer, runForJudge, runSummary, type CodeRun, type CodingProblem } from "../../src/entities/coding";
import type { RecordingSession } from "../../src/entities/recording";
import { buildCodingSystemPrompt, codingNow } from "../../src/features/chatbot/api/buildCodingPrompt";
import { askForCodeNudge } from "../../src/features/chatbot/lib/codeNudge";
import { NUDGE_RULES, CanvasWatcher } from "../../src/features/chatbot/lib/canvasNudge";
import { TYPING_PAUSE_MS, isTyping } from "../../src/features/chatbot/lib/turnTaking";
import { readPastedSetup } from "../../src/features/coding/api/setUpPasted";
import { readOwnTest, sameAnswer, showInput, showValue } from "../../src/features/coding/lib/runTests";
import { followUpIsDue, problemText, toRecord } from "../../src/features/coding/lib/sessions";
import { starterCode } from "../../src/features/coding/model/java";
import { PROBLEMS } from "../../src/features/coding/model/problems";
import { buildJudgePrompt } from "../../src/features/judge/api/buildJudgePrompt";
import { EvidenceChecker } from "../../src/features/judge/lib/evidence";
import { allLines, readInterview } from "../../src/features/judge/lib/timeline";
import { buildScorecard } from "../../src/features/judge/lib/scorecard";
import { rubricFor } from "../../src/features/judge/model/rubric";
import { Recorder } from "../../src/features/recorder/model/Recorder";
import { lineDiff } from "../../src/shared/utils/lineDiff";
import { CODING_SAMPLES } from "../judge/samples";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const MIN = 60_000;
const [gift] = PROBLEMS;

describe("comparing answers", () => {
  it("wants the same values in the same order, unless any order will do", () => {
    expect(sameAnswer([1, 2], [1, 2])).toBe(true);
    expect(sameAnswer([2, 1], [1, 2])).toBe(false);
    expect(sameAnswer([2, 1], [1, 2], "any")).toBe(true);
    expect(sameAnswer([1, 1], [1, 2], "any")).toBe(false);
    expect(sameAnswer([[1], [2]], [[1], [2], []])).toBe(false);
    expect(sameAnswer(null, [])).toBe(false);
    expect(sameAnswer(0.1 + 0.2, 0.3)).toBe(true);
    expect(sameAnswer(1000000, 1000001)).toBe(false);
  });
});

describe("showing inputs", () => {
  it("writes them like the question does, and cuts long ones", () => {
    expect(showInput(gift, [[1, 2], 3])).toBe("prices = [1, 2], card = 3");
    expect(showValue(["a,b", null])).toBe('["a,b", null]');
    expect(showValue(Array.from({ length: 200_000 }, (_, i) => i)).length).toBeLessThan(310);
    expect(showInput(PROBLEMS.find((p) => p.id === "recent-files")!, { ops: ["RecentFiles", "open"], args: [[2], [1]] })).toBe("new RecentFiles(2) open(1)");
  });

  it("reads your own input, and says which one it can't read", () => {
    expect(readOwnTest(gift, ["[4, 5]", "9"]).args).toEqual([[4, 5], 9]);
    expect(() => readOwnTest(gift, ["[4, 5", "9"])).toThrow(/Couldn't read prices/);
  });
});

const run: CodeRun = {
  status: "ok",
  printed: "",
  ms: 5,
  tests: [
    { name: "example 1", group: "example", status: "failed", input: "x = 1", expected: "2", output: "3" },
    { name: "empty text", group: "hidden", status: "failed", input: 'text = ""', expected: "true", output: "false" },
    { name: "deep", group: "hidden", status: "passed", input: "x", expected: "1", output: "1" },
  ],
};

describe("what a run tells", () => {
  it("gives Hobbs counts only for hidden tests, and the judge the rest", () => {
    expect(runSummary(run)).toBe("0 of 1 examples and 1 of 2 hidden tests passed");
    expect(runForInterviewer(run)).toContain("example 1 (x = 1) returned 3, expected 2");
    expect(runForInterviewer(run)).not.toContain("empty text");
    expect(runForJudge(run)).toContain('hidden test "empty text"');
  });
});

describe("a pasted question", () => {
  const good = {
    title: "Add Up",
    method: "add",
    params: [{ name: "a", type: "int[]" }, { name: "b", type: "List<String>" }],
    returns: "int",
    examples: [{ args: [[1], ["x"]], expected: 1 }],
    hidden: [{ name: "none", args: [[], []], expected: 0 }, { args: [[1]], expected: 0 }],
  };

  it("gets starter code and tests, keeping your words", () => {
    const p = readPastedSetup("My question.\n", good);
    expect(p.statement).toBe("My question.");
    expect(starterCode(p)).toContain("public int add(int[] a, List<String> b) {");
    expect(p.hidden).toHaveLength(1); // the one with a missing argument is dropped
  });

  it.each([
    ["a type tests can't use", { ...good, returns: "Map<String, Integer>" }],
    ["code hidden in a name", { ...good, method: "f() { System.exit(0); } int g" }],
    ["code hidden in a type", { ...good, params: [{ name: "a", type: "int a) { while(true); } int g(int" }] }],
    ["no examples", { ...good, examples: [] }],
    ["nothing at all", {}],
  ])("falls back to a plain main method for %s", (_name, raw) => {
    const p = readPastedSetup("My question.", raw);
    expect(p.call).toBeUndefined();
    expect(starterCode(p)).toContain("public static void main");
  });
});

describe("Hobbs in a coding interview", () => {
  it("sees the code, keeps out of the way and never gives it away", () => {
    const prompt = buildCodingSystemPrompt(problemText(gift), "Staff Engineer", "Hobbs", "staff");
    expect(codingNow(undefined, "int x = 1;")).toContain("int x = 1;");
    expect(prompt).toContain("prices = [12, 5, 30, 8], card = 20 gives [0, 3]");
    expect(prompt).toContain("Never name an algorithm, a data structure or a bug");
    // What he asks at the end stays out of his instructions, so he can't ask it early.
    expect(prompt).not.toContain(gift.followUp);
  });

  it("counts typing as being busy", () => {
    expect(isTyping(undefined)).toBe(false);
    expect(isTyping(1000, 1000 + TYPING_PAUSE_MS - 1)).toBe(true);
    expect(isTyping(1000, 1000 + TYPING_PAUSE_MS)).toBe(false);
  });

  it("doesn't look at the code while it's being typed", () => {
    const watcher = new CanvasWatcher();
    const looks: number[] = [];
    // Steady typing until minute 12, then a pause.
    for (let t = 0; t < 14 * MIN; t += 1000) {
      if (watcher.due(t, 45 * MIN, () => `line ${Math.min(t, 12 * MIN)}`)) looks.push(t);
    }
    expect(looks).toEqual([12 * MIN + NUDGE_RULES.settledMs]);
  });

  const nudge = async (reply: string, code = "int[] seen;") => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: reply })));
    return askForCodeNudge("local", "fast", {
      question: "Find two items.",
      history: [{ role: "user", text: "I'll use two loops.", timestamp: "", elapsedMs: 0, source: "voice" }],
      look: { canvas: code, before: "" },
      levelLabel: "Engineering Manager",
      interviewerName: "Hobbs",
    });
  };

  it("asks about a change of direction, but drops anything that hints", async () => {
    expect(await nudge("QUIET")).toBeUndefined();
    expect(await nudge("NUDGE: I see you've dropped the second loop. Walk me through that.")).toBe("I see you've dropped the second loop. Walk me through that.");
    expect(await nudge("NUDGE: Would a hash map help here?")).toBeUndefined();
    expect(await nudge("NUDGE: Have you thought about an empty list?")).toBeUndefined();
    expect(await nudge("NUDGE: There may be a bug in that loop.")).toBeUndefined();
    // Once it's in the code, he may call it by its name.
    expect(await nudge("NUDGE: What goes into that hash map?", "HashMap<Integer, Integer> m;")).toBe("What goes into that hash map?");
  });

  it("asks the follow-up only once it's solved, or late when nothing can be run", () => {
    const at = (minutes: number, rest: { solvedAtMs?: number; canRun: boolean }) =>
      followUpIsDue({ elapsedMs: minutes * MIN, leftMs: (45 - minutes) * MIN, baseMs: 45 * MIN, ...rest });
    expect(at(30, { canRun: true })).toBe(false);
    expect(at(20.5, { canRun: true, solvedAtMs: 20 * MIN })).toBe(false);
    expect(at(22, { canRun: true, solvedAtMs: 20 * MIN })).toBe(true);
    expect(at(40, { canRun: true, solvedAtMs: 20 * MIN })).toBe(false);
    expect(at(20, { canRun: false })).toBe(false);
    expect(at(30, { canRun: false })).toBe(true);
  });
});

describe("recording the code", () => {
  const scene = { elements: [], appState: {}, files: {} };
  const problem: CodingProblem = gift;

  async function record(type: (recorder: Recorder, wait: (ms: number) => void) => void): Promise<RecordingSession> {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: 1_000_000 });
    window.recordingAPI = { save: async () => [] } as unknown as Window["recordingAPI"];
    const recorder = new Recorder();
    const coding = toRecord(problem, { language: "java", code: "start" }, true);
    await recorder.start("c", "Name", scene, false, "Q", 45, { ...coding, startCode: "start", code: "start" });
    type(recorder, (ms) => vi.advanceTimersByTime(ms));
    const stopped = recorder.stop(scene);
    vi.useRealTimers();
    return (await stopped)!;
  }
  const kept = (s: RecordingSession) => s.events.filter((e) => e.action === "code_changed").map((e) => [e.elapsedMs, e.code]);

  it("keeps a copy when you pause, one now and then while you type, and the last one", async () => {
    const session = await record((r, wait) => {
      wait(1000);
      r.recordCode("a");
      wait(500);
      r.recordCode("ab");
      wait(30_000); // settled long ago
      for (let i = 0; i < 60; i++) {
        r.recordCode(`ab${i}`);
        wait(1000);
      }
      r.recordCode("end");
    });
    const copies = kept(session);
    expect(copies[0]).toEqual([10_000, "ab"]);
    expect(copies.at(-1)![1]).toBe("end");
    expect(copies.length).toBeGreaterThanOrEqual(4);
    expect(copies.length).toBeLessThanOrEqual(7);
    expect(session.coding).toMatchObject({ code: "end", startCode: "start", canRun: true });
    expect(JSON.stringify(session.coding)).not.toContain("one item is half the card");
  });

  it("puts the code on the timeline before the run that used it", async () => {
    const session = await record((r, wait) => {
      wait(1000);
      r.recordCode("x");
      r.recordRun(run, "summary");
    });
    expect(session.events.map((e) => e.action)).toEqual(["code_changed", "code_run"]);
    expect(session.events[1].run).toEqual(run);
  });
});

describe("what changed between two versions", () => {
  it("lists lines, ignoring indentation", () => {
    expect(lineDiff("a\n  b\nc", "a\nb\nd\nc")).toEqual({ added: ["d"], removed: [] });
    expect(lineDiff("a\nb\nc\nd", "a\nx\nc\ny\nd")).toEqual({ added: ["x", "y"], removed: ["b"] });
    expect(lineDiff("", "a")).toEqual({ added: ["a"], removed: [] });
    expect(lineDiff("a", "a")).toEqual({ added: [], removed: [] });
  });
});

describe("the judge in a coding interview", () => {
  const [strong, weak] = CODING_SAMPLES.map((s) => s.session);
  const prompt = (s: RecordingSession) => buildJudgePrompt(s, readInterview(s), [], "em").map((m) => m.content).join("\n");

  it("reads talk, code and runs on one clock, in phases", () => {
    const interview = readInterview(strong);
    expect(interview.phases.map((p) => p.title)).toEqual(["Understanding the question", "Approach", "Coding", "Testing", "Follow-up and wrap-up"]);
    const lines = allLines(interview);
    expect(lines.find((l) => l.who === "Code")!.text).toContain("wrote Map<Integer, Integer> last = new HashMap<>();");
    expect(lines.find((l) => l.who === "Test run")!.text).toBe("2 of 2 examples and 5 of 5 hidden tests passed");
    expect(lines.find((l) => l.who === "Interviewer (follow-up)")).toBeTruthy();
  });

  it("gets the final code numbered, the question and its own rubric", () => {
    const all = prompt(strong);
    expect(all).toContain("[C3]     public int longestFresh(int[] songs) {");
    expect(all).toContain("A radio station logs");
    expect(all).toContain("Time & Memory Cost");
    expect(all).not.toContain("High-Level Architecture");
    expect(all).toContain("hash-tables:");
    expect(all).not.toContain("sharding:");
  });

  it("scores debugging and the follow-up only when they came up", () => {
    const names = (s: RecordingSession) => rubricFor("em", s).map((a) => a.name);
    expect(names(strong)).toContain("Handling the Follow-up");
    expect(names(strong)).not.toContain("Debugging");
    expect(names(weak)).toContain("Debugging");
    expect(names(weak)).not.toContain("Handling the Follow-up");
  });

  it("puts the final code and the last run on the scorecard", () => {
    const card = buildScorecard(strong, { overallScore: 4, dimensions: [] } as unknown as Parameters<typeof buildScorecard>[1], "Playlist");
    expect(card).toContain("```java\nimport java.util.*;");
    expect(card).toContain("Last run: 2 of 2 examples and 5 of 5 hidden tests passed.");
    expect(card).toContain("**Follow-up:**");
  });

  it("doesn't blame anyone for not running code that couldn't be run", () => {
    const off = { ...strong, coding: { ...strong.coding!, canRun: false } };
    expect(prompt(off)).toContain("Never count that against them");
    expect(prompt(strong)).not.toContain("Never count that against them");
  });

  it("finds quotes from the code, and knows what was never mentioned", () => {
    const checker = new EvidenceChecker(readInterview(strong));
    expect(checker.check({ note: "n", quote: "best = Math.max(best, i - from + 1)" })).toMatchObject({ source: "code" });
    expect(checker.check({ note: "n", quote: "best = Math.min(first, second)" })).toBeUndefined();
    // One line off: the right speaker still gets the credit.
    expect(checker.check({ note: "n", line: "L1", quote: "I want the longest run with no song twice" })).toMatchObject({ source: "candidate", atMs: 50_000 });
    expect(checker.neverMentioned(["recursion", "priority queue"])).toBe(true);
    expect(checker.neverMentioned(["hash"])).toBe(false); // it's in "HashMap"
    // The names of hidden tests are ours, not something the candidate said.
    const weakChecker = new EvidenceChecker(readInterview(weak));
    expect(weakChecker.neverMentioned(["half the card"])).toBe(true);
  });
});
