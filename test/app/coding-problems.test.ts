// Proves the built-in problems: a Java solution for each one passes every example
// and hidden test, run for real by the same runner the app uses.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import "./setup";
import { PROBLEMS, hiddenTests } from "../../src/features/coding/model/problems";
import { starterCode } from "../../src/features/coding/model/java";
import { runTests } from "../../src/features/coding/lib/runTests";
// @ts-expect-error plain JavaScript, no types
import { runCode, runInfo } from "../../server/code-runner.mjs";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "solutions");
const hasJava = runInfo().languages.java.ok as boolean;

beforeAll(() => {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => new Response(JSON.stringify(await runCode(JSON.parse(String(init.body))))));
});
afterAll(() => vi.unstubAllGlobals());

const notPassed = (run: Awaited<ReturnType<typeof runTests>>) => run.tests.filter((t) => t.status !== "passed");

describe("built-in coding problems", () => {
  it("have their own names, examples and tests", () => {
    expect(new Set(PROBLEMS.map((p) => p.id)).size).toBe(PROBLEMS.length);
    expect(new Set(PROBLEMS.map((p) => p.title)).size).toBe(PROBLEMS.length);
    expect(PROBLEMS.map((p) => p.number)).toEqual(PROBLEMS.map((_, i) => i + 1));
    for (const p of PROBLEMS) {
      expect(p.examples.length, p.id).toBeGreaterThan(0);
      expect(p.hidden.length, p.id).toBeGreaterThan(2);
      expect(hiddenTests(p).every((t) => t.name), p.id).toBe(true);
    }
  });

  // CI has Java; without it there's nothing to run these with.
  it.runIf(hasJava).each(PROBLEMS.map((p) => [p.id, p] as const))("%s: the solution passes everything", async (id, problem) => {
    const run = await runTests(problem, "java", readFileSync(path.join(DIR, `${id}.java`), "utf8"));
    expect({ status: run.status, printed: run.printed }).toEqual({ status: "ok", printed: "" });
    expect(notPassed(run)).toEqual([]);
  });

  it.runIf(hasJava).each(PROBLEMS.map((p) => [p.id, p] as const))("%s: the starter code compiles but doesn't pass", async (_id, problem) => {
    const run = await runTests(problem, "java", starterCode(problem));
    expect(run.status).toBe("ok");
    expect(notPassed(run).length).toBeGreaterThan(0);
  });

  it.runIf(hasJava)("a slow solution runs out of time on the large input", async () => {
    // Fills a set again for every item: on a fast computer, Java gets through two bare loops within the limit.
    const slow = `class Solution {
    public int[] pickTwo(int[] prices, int card) {
        for (int i = 0; i < prices.length; i++) {
            java.util.Set<Integer> seen = new java.util.HashSet<>();
            for (int j = i + 1; j < prices.length; j++) {
                if (prices[i] + prices[j] == card) return new int[] {i, j};
                seen.add(prices[j]);
            }
        }
        return null;
    }
}`;
    const run = await runTests(PROBLEMS[0], "java", slow);
    expect(run.tests.filter((t) => t.group === "example").every((t) => t.status === "passed")).toBe(true);
    expect(run.tests.at(-1)).toMatchObject({ name: "200,000 items", status: "timeout" });
  });
});
