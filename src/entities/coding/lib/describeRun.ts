import { countTests, type CodeRun, type TestOutcome } from "../model/types";

const TROUBLE: Record<Exclude<CodeRun["status"], "ok">, string> = {
  "compile-error": "The code didn't compile",
  timeout: "The run was stopped because it took too long",
  "output-limit": "The run was stopped because it printed too much",
  crashed: "The program stopped before it finished",
  stopped: "The run was stopped by hand",
};

/** One line about a run, e.g. "2 of 2 examples and 3 of 6 hidden tests passed". */
export function runSummary(run: CodeRun): string {
  if (run.of === "main") return run.status === "ok" ? "Your main method ran to the end" : TROUBLE[run.status];
  if (run.of === "change") return `Tests for the change: ${runSummary({ ...run, of: undefined })}`;
  if (run.status !== "ok") return TROUBLE[run.status];
  const parts = (["example", "hidden"] as const).flatMap((group) => {
    const { passed, total } = countTests(run, group);
    return total ? [`${passed} of ${total} ${group === "example" ? "examples" : "hidden tests"}`] : [];
  });
  const own = run.tests.some((t) => t.group === "yours") ? "ran with your own input" : "";
  return [parts.length ? `${parts.join(" and ")} passed` : "", own].filter(Boolean).join("; ") || "The program ran to the end";
}

/** What a test did, in words. */
export function outcomeText(t: TestOutcome): string {
  if (t.status === "passed") return "passed";
  if (t.status === "error") return `stopped with ${t.error}`;
  if (t.status === "timeout") return "took too long";
  if (t.status === "not-run") return "didn't run";
  return t.status === "ran" ? `returned ${t.output}` : `returned ${t.output}, expected ${t.expected}`;
}

/** What someone's own main method did, for the interviewer and the judge. */
function ownRun(run: CodeRun): string | undefined {
  if (run.of !== "main" || run.status === "compile-error") return undefined;
  return `${run.status === "ok" ? "Their own main method ran to the end" : `Their own main method: ${TROUBLE[run.status].toLowerCase()}`}. It printed: ${run.printed.slice(0, 400) || "nothing"}`;
}

/**
 * A run as the interviewer sees it. He learns how many hidden tests passed but not which
 * ones failed or why, so he can't let it slip.
 */
export function runForInterviewer(run: CodeRun): string {
  const lines = [ownRun(run) ?? runSummary(run)];
  if (run.status === "compile-error" && run.printed) lines.push(run.printed.slice(0, 800));
  for (const t of run.tests) {
    if (t.group !== "hidden" && t.status !== "passed") lines.push(`${t.name} (${t.input}) ${outcomeText(t)}`);
  }
  return lines.join("\n");
}

/** A run as the judge sees it, with the hidden tests that failed. */
export function runForJudge(run: CodeRun): string {
  const lines = [ownRun(run) ?? runSummary(run)];
  if (run.status === "compile-error" && run.printed) lines.push(`first message: ${run.printed.split("\n")[0]}`);
  const failed = run.tests.filter((t) => t.status !== "passed" && t.status !== "not-run");
  for (const t of failed.slice(0, 6)) lines.push(`${t.group === "hidden" ? "hidden test" : t.group === "yours" ? "their own input" : "example"} "${t.name}" with ${t.input.slice(0, 160)} ${outcomeText(t)}`);
  return lines.join(". ");
}
