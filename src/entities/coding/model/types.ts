/** What a session practises. Sessions from before coding interviews have no kind. */
export type SessionKind = "system-design" | "coding";

export type CodeLanguage = "java";

export type Param = { name: string; type: string };

/** How the tests call the code: one method, or a class that's built and then used. */
export type CodeCall =
  | { kind: "method"; name: string; params: Param[]; returns: string }
  | { kind: "class"; name: string; params: Param[]; methods: { name: string; params: Param[]; returns: string }[] };

/** Input for one test: the method's arguments, or the calls to make on the class (the constructor first). */
export type TestInput = unknown[] | { ops: string[]; args: unknown[][] };

export type CodingTest = { name?: string; args: TestInput; expected: unknown };

export type CodingProblem = {
  /** Built-in problems have one; a pasted question doesn't. */
  id?: string;
  title: string;
  difficulty?: "Easy" | "Medium" | "Hard";
  /** Plain text; `code` in backticks. */
  statement: string;
  /** Tests you can see, with a note where it helps. */
  examples: (CodingTest & { note?: string })[];
  constraints: string[];
  /** Missing when a pasted question couldn't be given tests: you run your own main method. */
  call?: CodeCall;
  /** "any" when the order of a returned list doesn't matter. */
  order?: "any";
  /** Tests that only count: what's in them shows after the interview. */
  hidden: CodingTest[];
  /** What the interviewer asks once it works. */
  followUp?: string;
};

export type TestOutcome = {
  name: string;
  group: "example" | "yours" | "hidden";
  /** "ran" is your own input: there's no expected answer to compare with. */
  status: "passed" | "failed" | "error" | "timeout" | "not-run" | "ran";
  input: string;
  expected?: string;
  output?: string;
  error?: string;
  printed?: string;
  ms?: number;
};

export type CodeRun = {
  status: "ok" | "compile-error" | "timeout" | "output-limit" | "crashed" | "stopped";
  tests: TestOutcome[];
  /** Compiler messages, or what a program without tests printed. */
  printed: string;
  ms: number;
};

/** The coding part of a saved session file (see ExcalidrawFile). */
export type CodingFile = {
  language: CodeLanguage;
  code: string;
  /** A built-in problem by its id, or a pasted one in full. */
  problemId?: string;
  problem?: CodingProblem;
};

/** The coding part of a recording. */
export type CodingRecord = {
  language: CodeLanguage;
  problem: Omit<CodingProblem, "hidden">;
  startCode: string;
  /** The code as it stands; the final code once the recording is done. */
  code: string;
  /** Whether running code was allowed. */
  canRun: boolean;
};

/** Results by group, e.g. for "5 of 8 hidden tests passed". */
export function countTests(run: CodeRun, group?: TestOutcome["group"]): { passed: number; total: number } {
  const tests = run.tests.filter((t) => t.group !== "yours" && (!group || t.group === group));
  return { passed: tests.filter((t) => t.status === "passed").length, total: tests.length };
}

/** True when there were tests and all of them passed. */
export function allPassed(run: CodeRun | undefined): boolean {
  if (!run) return false;
  const { passed, total } = countTests(run);
  return total > 0 && passed === total;
}
