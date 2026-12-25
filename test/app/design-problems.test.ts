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
