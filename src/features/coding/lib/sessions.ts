import type { CodingFile, CodingProblem, CodingRecord } from "../../../entities/coding";
import { saveChatDraft } from "../../../shared/lib/storage/sessionDrafts";
import { starterCode } from "../model/java";
import { findProblem } from "../model/problems";
import { showInput, showValue } from "./runTests";

/** The whole question as text, for the interviewer and the judge. */
export function problemText(problem: Omit<CodingProblem, "hidden">): string {
  const examples = problem.examples.map(
    (e) => `- ${showInput(problem, e.args)} gives ${showValue(e.expected)}${e.note ? ` (${e.note})` : ""}`,
  );
  return [
    problem.id ? problem.statement.replace(/`/g, "") : problem.statement,
    // A pasted question already holds its own examples.
    problem.id && examples.length ? `Examples:\n${examples.join("\n")}` : "",
    problem.constraints.length ? `Limits:\n${problem.constraints.map((c) => `- ${c}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The problem a saved session is about. */
export function problemOf(file: CodingFile | undefined): CodingProblem | undefined {
  return file?.problem ?? findProblem(file?.problemId);
}

/** Creates a session for this problem and makes it the active one. */
export async function createCodingSession(problem: CodingProblem): Promise<string> {
  const created = await window.canvasAPI.create(problem.title, "coding");
  const coding: CodingFile = {
    language: "java",
    code: starterCode(problem),
    ...(problem.id ? { problemId: problem.id } : { problem }),
  };
  await window.canvasAPI.save(created.id, { type: "excalidraw", version: 2, elements: [], files: {}, coding });
  await saveChatDraft({ canvasId: created.id, interviewQuestion: problem.title, interviewQuestionFull: problemText(problem), messages: [] });
  return created.id;
}

/** What a recording keeps about the coding part. */
export function toRecord(problem: CodingProblem, file: CodingFile, canRun: boolean): CodingRecord {
  const { hidden: _hidden, ...kept } = problem;
  const { id, title, difficulty, statement, examples, constraints, call, order, followUp } = kept;
  return {
    language: file.language,
    problem: { id, title, difficulty, statement, examples, constraints, call, order, followUp },
    startCode: starterCode(problem),
    code: file.code,
    canRun,
  };
}

/**
 * When Jarvis asks his follow-up: a while after everything passed, or, when code can't be run,
 * once most of the time is gone. Someone still working on the question isn't given a new one.
 */
export function followUpIsDue(clock: { elapsedMs: number; leftMs: number; baseMs: number; solvedAtMs?: number; canRun: boolean }): boolean {
  if (clock.leftMs < 8 * 60_000) return false;
  if (clock.canRun) return clock.solvedAtMs !== undefined && clock.elapsedMs - clock.solvedAtMs >= 90_000;
  return clock.elapsedMs >= clock.baseMs * 0.65;
}
