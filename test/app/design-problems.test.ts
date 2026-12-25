// Proves the low-level design problems with real Java: the tests accept very different
// designs, before and after the change, and catch the usual mistakes.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import "./setup";
import { runTests, showSteps } from "../../src/features/coding/lib/runTests";
import { problemText } from "../../src/features/coding/lib/sessions";
import { DESIGN_PROBLEMS, withChange, type DesignProblem } from "../../src/features/coding/model/designProblems";
import { starterCode } from "../../src/features/coding/model/java";
import { PROBLEMS } from "../../src/features/coding/model/problems";
// @ts-expect-error plain JavaScript, no types
import { runCode, runInfo } from "../../server/code-runner.mjs";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "designs");
const hasJava = runInfo().languages.java.ok as boolean;
const design = (id: string, name: string) => readFileSync(path.join(DIR, id, `${name}.java`), "utf8");

beforeAll(() => {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => new Response(JSON.stringify(await runCode(JSON.parse(String(init.body))))));
});
afterAll(() => vi.unstubAllGlobals());

const failures = async (problem: DesignProblem, code: string) => {
  const run = await runTests(problem, "java", code);
  expect({ status: run.status, printed: run.printed }).toEqual({ status: "ok", printed: "" });
  return run.tests.filter((t) => t.status !== "passed");
};

describe("low-level design problems", () => {
  it("have their own names, examples, named hidden tests and one change", () => {
    const all = [...PROBLEMS, ...DESIGN_PROBLEMS];
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    expect(new Set(all.map((p) => p.title)).size).toBe(all.length);
    expect(DESIGN_PROBLEMS.map((p) => p.number)).toEqual(DESIGN_PROBLEMS.map((_, i) => i + 1));
    for (const p of DESIGN_PROBLEMS) {
      for (const stage of [p, p.change]) {
        expect(stage.examples.length, p.id).toBeGreaterThan(0);
        expect(new Set(stage.hidden.map((t) => t.name)).size, p.id).toBe(stage.hidden.length);
        expect(stage.hidden.every((t) => t.name), p.id).toBe(true);
      }
      expect(p.judgeNotes.length, p.id).toBeGreaterThan(2);
    }
  });

  it("don't give the change or the design away in the question", () => {
    for (const p of DESIGN_PROBLEMS) {
      const question = problemText(p);
      expect(question).not.toContain(p.followUp);
      expect(question).not.toContain(p.change.statement.split("\n")[0]);
      for (const note of p.judgeNotes) expect(question).not.toContain(note);
      expect(question).not.toMatch(/entit|pattern|interface|strategy/i);
    }
  });

  it("read as calls with what each gives", () => {
    expect(showSteps(DESIGN_PROBLEMS[0].examples[1])).toEqual([
      { call: "new ParkingLot(0, 1, 0)" },
      { call: 'enter("KA-01", "car", 5)', gives: '"M1"' },
      { call: 'leave("KA-01", 70)', gives: "40" },
      { call: 'leave("KA-01", 71)', gives: "-1" },
    ]);
  });
});

describe.runIf(hasJava).each(DESIGN_PROBLEMS.map((p) => [p.id, p] as const))("%s with real Java", (id, problem) => {
  const changed = withChange(problem) as DesignProblem;

  it("many small classes and one big class both pass", async () => {
    expect(await failures(problem, design(id, "many-classes"))).toEqual([]);
    expect(await failures(problem, design(id, "one-class"))).toEqual([]);
  });

  it("both pass again once the change is built, and not before", async () => {
    expect((await failures(changed, design(id, "many-classes"))).length).toBeGreaterThan(0);
    expect(await failures(changed, design(id, "many-classes.changed"))).toEqual([]);
    expect(await failures(changed, design(id, "one-class.changed"))).toEqual([]);
  });

  it("the starter code compiles but doesn't pass", async () => {
    expect((await failures(problem, starterCode(problem))).length).toBeGreaterThan(0);
  });
});

describe.runIf(hasJava)("the parking lot catches", () => {
  const [parking] = DESIGN_PROBLEMS;
  const changed = withChange(parking) as DesignProblem;
  const broken = async (problem: DesignProblem, name: string, right: string, wrong: string) => {
    const code = design("parking-lot", name);
    expect(code).toContain(right);
    return (await failures(problem, code.replace(right, wrong))).map((t) => t.name);
  };

  it.each([
    ["an hour that isn't rounded up", "(minutes + 59) / 60", "minutes / 60", "exactly one hour, and one minute more"],
    ["a car in a small spot", 'vehicle.equals("car") ? 1 : 2', "0", "a car can't use a small spot"],
    ["a plate that parks twice", 'if (since.containsKey(plate)) return "ALREADY IN";', "", "a plate that's already inside takes no second spot"],
    ["a spot that's never freed", "row[i] = null", "row[i] = plate", "the lowest number first, also after someone left"],
  ])("%s", async (_what, right, wrong, test) => {
    expect(await broken(parking, "one-class", right, wrong)).toContain(test);
  });

  it("a price that goes with the spot instead of the vehicle", async () => {
    expect(await broken(changed, "many-classes.changed", "pricing.fee(stay.kind,", "pricing.fee(VehicleKind.values()[stay.spot.size().ordinal()],")).toEqual([
      "a motorcycle in a large spot pays its own price",
    ]);
  });

  it("and says which call went wrong", async () => {
    const [failed] = await failures(parking, design("parking-lot", "one-class").replace("* 20;", "* 10;"));
    expect(failed).toMatchObject({ name: "example 2", expected: "40", output: '20 from call 2, leave("KA-01", 70)' });
  });
});

// In the plain one-class design, before the change or after it.
const MISTAKES: Record<string, [what: string, stage: "before" | "after", right: string, wrong: string, test: string][]> = {
  "vending-machine": [
    ["change from the machine's own coins only", "before", "after[i] = have[i] + in[i];", "after[i] = have[i];", "the coins just put in can be used as change"],
    ["a refused sale that keeps the money", "before", 'if (back > 0) return "NO CHANGE";', 'if (back > 0) { in = new int[4]; return "NO CHANGE"; }', "no exact change leaves the money and the product where they are"],
    ["change that never leaves the machine", "before", "after[i]--;", "", "a coin that went out as change is gone"],
    ["a cancel that pays out twice", "before", "in = new int[4];\n        return text.trim();", "return text.trim();", "cancelling gives the same coins back, once"],
    ["checking the money before the slot", "before", 'return "SOLD OUT";', 'return paidIn() == 0 ? "NOT ENOUGH" : "SOLD OUT";', "sold out comes before not enough"],
    ["a card that keeps paying", "after", "card = false;\n            counts", "counts", "coins fall through while a card is waiting"],
    ["a card that outlives a cancel", "after", 'String text = "";\n        card = false;', 'String text = "";', "cancelling lets go of the card"],
    ["a card on top of coins", "after", 'money.equals("card") && paidIn() == 0', 'money.equals("card")', "a card is ignored when coins are in"],
  ],
  library: [
    ["a returned copy that anyone can take", "before", "if (waiting.isEmpty())", "if (true)", "a returned copy is kept for the first in the queue"],
    ["new copies that skip the queue", "before", "for (int i = 0; i < copies; i++) next(title);", "queue.computeIfAbsent(title, t -> new ArrayList<>());\n        free.merge(title, copies, Integer::sum);", "new copies go to the queue first"],
    ["a second place in the queue", "before", "if (!waiting.contains(member)) waiting.add(member);\n                return \"WAITING \" + (waiting.indexOf(member) + 1);", "waiting.add(member);\n                return \"WAITING \" + waiting.size();", "asking again keeps your place"],
    ["a fee on the last day", "before", "day - until)", "day - until + 1)", "a day late on a standard card, and right on time"],
    ["a card that changes when someone joins again", "before", "if (cards.containsKey(member)) return false;", "if (cards.put(member, card) != null) return false;", "joining twice changes nothing"],
    ["a visitor in the queue", "after", 'if (card.equals("visitor")) return "NONE FREE";', 'if (card.equals("visitor")) { queue.get(title).add(member); return "NONE FREE"; }', "a visitor who was turned away isn't in the queue"],
    ["everyone at the old fee", "after", 'card.equals("student") ? 2 :', 'card.equals("student") ? 5 :', "a student's days and fee"],
  ],
  "request-quota": [
    ["a refused call that counts for everyone", "before", "if (left(customer, second) <= 0) return false;", "if (left(customer, second) <= 0) { all++; return false; }", "a call its own limit refuses takes nothing from the shared one"],
    ["a shared limit that never starts again", "before", "all = 0;\n", "\n", "the shared limit stops everyone"],
    ["periods that start with the first call", "before", "if (second / seconds != period) {\n            period = second / seconds;", "if (all == 0) period = second;\n        if (second - period >= seconds) {\n            period = second;", "everyone starts again with the next period"],
    ["a call that counts a second too long", "after", "at + seconds <= second", "at + seconds < second", "calls drop out one by one"],
    ["refused calls that are remembered", "after", "if (left(customer, second) <= 0) return false;", "if (left(customer, second) <= 0) {\n            if (calls.containsKey(customer)) calls.get(customer).add(second);\n            return false;\n        }", "a refused call doesn't count against them later"],
    ["everyone counted the new way", "after", "if (calls.containsKey(customer)) calls.get(customer).add(second);\n        else", "limits.putIfAbsent(customer, per);\n        calls.computeIfAbsent(customer, c -> new ArrayList<>());\n        if (calls.containsKey(customer)) calls.get(customer).add(second);\n        else", "the others still start again with the period"],
  ],
  elevators: [
    ["only looking at the distance", "before", "steps += Math.abs(stop - floor) + 1;\n                floor = stop;", "", "work that's still to do counts"],
    ["stops that take no time to plan with", "before", "Math.abs(stop - floor) + 1", "Math.abs(stop - floor)", "rides are finished one after the other"],
    ["the highest number when it makes no difference", "before", "steps < least", "steps <= least", "the lowest number when it makes no difference"],
    ["a ride that's done when the person gets in", "before", "(todo.size() + 1) / 2", "todo.size() / 2", "a stop takes one step, and so does each floor"],
    ["an express that goes past its stop", "after", "Math.max(-most, Math.min(most, far))", "Integer.signum(far) * most", "one floor in the last step before a stop"],
    ["an express that only checks where it starts", "after", " || to > 0 && to < 10", "", "floors 1 to 9 are for the others, also when the express is nearer"],
    ["planning the express at the old speed", "after", "express ? 2 : 1", "1", "its rides are counted at its own speed"],
  ],
};

describe.runIf(hasJava).each(Object.entries(MISTAKES))("%s catches", (id, mistakes) => {
  const problem = DESIGN_PROBLEMS.find((p) => p.id === id)!;

  it.each(mistakes)("%s", async (_what, stage, right, wrong, test) => {
    const code = design(id, stage === "before" ? "one-class" : "one-class.changed");
    expect(code).toContain(right);
    const failed = await failures(stage === "before" ? problem : (withChange(problem) as DesignProblem), code.replace(right, wrong));
    expect(failed.map((t) => t.name)).toContain(test);
  });
});
