// Sends the code to the bridge with a problem's tests and works out what passed.
// The bridge only sees the inputs; the expected answers stay here.

import type { CodeLanguage, CodeRun, CodingProblem, CodingTest, TestInput, TestOutcome } from "../../../entities/coding";
import { LOCAL_AI } from "../../../shared/lib/ai/localMode";
import { hiddenTests } from "../model/problems";

export type RunInfo = {
  /** Turned off in the config file. */
  off?: boolean;
  /** The system's sandbox walls the code off (macOS). */
  sandbox?: boolean;
  languages: Partial<Record<CodeLanguage, { ok: boolean; detail: string }>>;
};

/** Whether code can be run here, and if not, why. `again` looks afresh. */
export async function fetchRunInfo(again = false): Promise<RunInfo | undefined> {
  if (!LOCAL_AI) return undefined;
  try {
    const response = await fetch(`/api/run${again ? "?again=1" : ""}`);
    return response.ok ? ((await response.json()) as RunInfo) : undefined;
  } catch {
    return undefined;
  }
}

/** Your own input, one JSON value per parameter. */
export function readOwnTest(problem: CodingProblem, fields: string[]): CodingTest {
  const params = problem.call?.kind === "method" ? problem.call.params : [];
  const args = params.map((p, i) => {
    try {
      return JSON.parse(fields[i] ?? "") as unknown;
    } catch {
      const example = p.type === "String" || p.type === "char" ? ', with text in "quotes"' : "";
      throw new Error(`Couldn't read ${p.name}. Write it like the examples${example}.`);
    }
  });
  return { name: "your input", args, expected: undefined };
}

const MAX_SHOWN = 300;
const short = (text: string) => (text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}…` : text);

/** A value the way the statement writes it, e.g. [1, 2]. */
export function showValue(value: unknown): string {
  // Long lists are cut before they're turned into text.
  const write = (v: unknown): string => (Array.isArray(v) ? `[${v.slice(0, 101).map(write).join(", ")}]` : JSON.stringify(v) ?? "nothing");
  return short(write(value));
}

const showCall = (op: string, args: unknown[] = []) => `${op}(${args.map(showValue).join(", ")})`;

/** A test of a low-level design as a list of calls, each with what it gives. The first one builds the front class. */
export function showSteps({ args, expected }: CodingTest): { call: string; gives?: string }[] {
  if (Array.isArray(args)) return [];
  return args.ops.map((op, i) => (i === 0 ? { call: `new ${showCall(op, args.args[0])}` } : { call: showCall(op, args.args[i]), gives: showValue((expected as unknown[])[i]) }));
}

/** Where a design's answers first go wrong: that call alone says more than the whole list. */
function firstDifference(args: TestInput, got: unknown, expected: unknown): { expected: string; output: string } | undefined {
  if (Array.isArray(args) || !Array.isArray(got) || !Array.isArray(expected)) return undefined;
  const at = expected.findIndex((e, i) => !sameAnswer(got[i], e));
  if (at < 1) return undefined;
  return { expected: showValue(expected[at]), output: `${showValue(got[at])} from call ${at}, ${showCall(args.ops[at], args.args[at])}` };
}

/** A test's input for reading: "prices = [12, 5], card = 20", or the calls made on a class. */
export function showInput(problem: Pick<CodingProblem, "call">, args: TestInput): string {
  if (!Array.isArray(args)) {
    return short(args.ops.slice(0, 40).map((op, i) => `${i === 0 ? "new " : ""}${showCall(op, args.args[i])}`).join(" "));
  }
  const names = problem.call?.kind === "method" ? problem.call.params.map((p) => p.name) : [];
  return short(args.map((a, i) => (names[i] ? `${names[i]} = ${showValue(a)}` : showValue(a))).join(", "));
}

/** True when two answers are the same, allowing for rounding. */
export function sameAnswer(got: unknown, expected: unknown, order?: "any"): boolean {
  if (typeof got === "number" && typeof expected === "number") {
    return Number.isInteger(got) && Number.isInteger(expected)
      ? got === expected
      : Math.abs(got - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
  }
  if (Array.isArray(got) && Array.isArray(expected)) {
    if (got.length !== expected.length) return false;
    const sorted = (list: unknown[]) => list.map((v) => JSON.stringify(v)).sort();
    if (order === "any") {
      const other = sorted(expected);
      return sorted(got).every((v, i) => v === other[i]);
    }
    return got.every((v, i) => sameAnswer(v, expected[i]));
  }
  return got === expected;
}

type RawTest = { status: "ok" | "error" | "timeout" | "not-run"; output?: unknown; error?: string; printed?: string; ms?: number };
type RawRun = { status: CodeRun["status"]; tests: RawTest[]; printed: string; ms: number };

function outcome(problem: CodingProblem, test: CodingTest, group: TestOutcome["group"], answer: RawTest, index: number): TestOutcome {
  // An empty linked list or tree is null in Java, and [] in the tests.
  const isNode = problem.call?.kind === "method" && /^(?:List|Tree)Node$/.test(problem.call.returns);
  const raw = isNode && answer.output === null ? { ...answer, output: [] } : answer;
  const asserted = group !== "yours";
  const status =
    raw.status !== "ok" ? raw.status : !asserted ? "ran" : sameAnswer(raw.output, test.expected, problem.order) ? "passed" : "failed";
  const wrong = status === "failed" && problem.change ? firstDifference(test.args, raw.output, test.expected) : undefined;
  return {
    name: test.name ?? `example ${index + 1}`,
    group,
    status,
    input: showInput(problem, test.args),
    ...(asserted && { expected: showValue(test.expected) }),
    ...(raw.status === "ok" && { output: showValue(raw.output) }),
    ...wrong,
    ...(raw.error && { error: raw.error }),
    ...(raw.printed && { printed: raw.printed }),
    ...(raw.ms !== undefined && { ms: raw.ms }),
  };
}

/**
 * Runs the examples, your own input if there is one, and the hidden tests, in that order.
 * A problem without a `call` has no tests: your own main method runs.
 */
export async function runTests(
  problem: CodingProblem,
  language: CodeLanguage,
  code: string,
  options: { own?: CodingTest; signal?: AbortSignal; of?: CodeRun["of"] } = {},
): Promise<CodeRun> {
  const { call } = problem;
  const tests = call
    ? [
        ...problem.examples.map((test) => ({ test, group: "example" as const })),
        ...(options.own ? [{ test: options.own, group: "yours" as const }] : []),
        ...hiddenTests(problem).map((test) => ({ test, group: "hidden" as const })),
      ]
    : [];
  const response = await fetch("/api/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language,
      code,
      ...(call && {
        call: call.kind === "class" ? { className: call.name } : { method: call.name },
        tests: tests.map((t) => t.test.args),
      }),
    }),
    signal: options.signal,
  });
  const data = (await response.json().catch(() => ({}))) as Partial<RawRun> & { error?: string };
  if (!response.ok || !data.status) throw new Error(data.error || "The local server couldn't run your code.");
  return {
    status: data.status,
    printed: data.printed ?? "",
    ms: data.ms ?? 0,
    ...(options.of && { of: options.of }),
    tests: (data.tests ?? []).map((raw, i) => outcome(problem, tests[i].test, tests[i].group, raw, i)),
  };
}
