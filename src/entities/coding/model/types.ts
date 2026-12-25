import type { WrittenPiece } from "../lib/codeEdits";

/** What a session practises. Sessions from before coding interviews have no kind. */
export type SessionKind = "system-design" | "coding" | "low-level-design" | "leadership";
/** The two where you write code. */
export type CodeKind = "coding" | "low-level-design";

export const SESSION_KIND_LABELS: Record<SessionKind, string> = {
  "system-design": "System design",
  coding: "Coding",
  "low-level-design": "Low-level design",
  leadership: "Leadership",
};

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
  /** Only low-level design problems have one: the change you build partway through. `followUp` announces it. */
  change?: DesignChange;
  /** What good designs of this problem keep apart. Only the judge sees it. */
  judgeNotes?: string[];
};

/** New requirements for a low-level design problem. From then on its tests take the place of the first ones. */
export type DesignChange = Pick<CodingProblem, "statement" | "examples" | "hidden">;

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
  /** In a low-level design interview: a run with the tests for the change, or of your own main method. */
  of?: "change" | "main";
};

/** One message to or from the AI partner in a low-level design interview. */
export type PartnerMessage = {
  from: "you" | "partner";
  text: string;
  /** What it wrote into the editor with this answer. */
  wrote?: {
    pieces: WrittenPiece[];
    /** The reply as the model gave it, so it sees its own format again on the next turn. */
    raw: string;
    /** They took it back with Undo. */
    undone?: boolean;
  };
};

/** The coding part of a saved session file (see ExcalidrawFile). */
export type CodingFile = {
  language: CodeLanguage;
  code: string;
  /** A built-in problem by its id, or a pasted one in full. */
  problemId?: string;
  problem?: CodingProblem;
  /** The change to a low-level design problem has been given. */
  changed?: boolean;
  /** What you and your AI partner wrote to each other. */
  partner?: PartnerMessage[];
};

/** The coding part of a recording. */
export type CodingRecord = {
  language: CodeLanguage;
  problem: Omit<CodingProblem, "hidden" | "change"> & { change?: Omit<DesignChange, "hidden"> };
  startCode: string;
  /** The code as it stands; the final code once the recording is done. */
  code: string;
  /** Whether running code was allowed. */
  canRun: boolean;
  /** Low-level design: whether there was an AI partner to work with. */
  partner?: boolean;
};

/** A low-level design interview: you design the classes yourself, and build one change to the requirements. */
export const isLowLevelDesign = (coding: Pick<CodingRecord, "problem"> | undefined): boolean => Boolean(coding?.problem.change);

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
