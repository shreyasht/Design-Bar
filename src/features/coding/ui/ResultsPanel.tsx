import { AlertCircle, CheckCircle2, CircleDashed, Terminal, XCircle } from "lucide-react";
import { allPassed, countTests, runSummary, type CodeRun, type TestOutcome } from "../../../entities/coding";

function OutcomeIcon({ status }: { status: TestOutcome["status"] }) {
  if (status === "passed") return <CheckCircle2 size={14} className="test-icon test-icon--passed" aria-label="Passed" />;
  if (status === "ran") return <Terminal size={14} className="test-icon" aria-label="Ran" />;
  if (status === "not-run") return <CircleDashed size={14} className="test-icon" aria-label="Didn't run" />;
  return <XCircle size={14} className="test-icon test-icon--failed" aria-label="Failed" />;
}

function Row({ name, value }: { name: string; value: string }) {
  return (
    <div className="test-row">
      <span>{name}</span>
      <code>{value}</code>
    </div>
  );
}

function Outcome({ test }: { test: TestOutcome }) {
  return (
    <li className="test-outcome">
      <div className="test-head">
        <OutcomeIcon status={test.status} />
        <strong>{test.name}</strong>
        {test.status === "timeout" ? <span>took too long, so it was stopped</span> : null}
        {test.status === "not-run" ? <span>didn&apos;t run</span> : null}
        {test.ms !== undefined && test.status !== "timeout" ? <span className="test-ms">{test.ms} ms</span> : null}
      </div>
      <Row name="Input" value={test.input} />
      {test.output !== undefined ? <Row name="Returned" value={test.output} /> : null}
      {test.expected !== undefined && test.status !== "passed" ? <Row name="Expected" value={test.expected} /> : null}
      {test.error ? <Row name="Stopped with" value={test.error} /> : null}
      {test.printed ? <pre className="test-printed">{test.printed.trimEnd()}</pre> : null}
    </li>
  );
}

/** The last run: examples and your own input in full, hidden tests as a count until the interview is over. */
export function ResultsPanel({ run, showHidden }: { run: CodeRun; showHidden: boolean }) {
  const shown = run.tests.filter((t) => t.group !== "hidden");
  const hidden = run.tests.filter((t) => t.group === "hidden");
  const { passed, total } = countTests(run, "hidden");
  const good = run.status === "ok" && (total + shown.length === 0 || allPassed(run));
  return (
    <div className="test-results" aria-live="polite">
      <p className={`test-summary ${good ? "test-summary--good" : "test-summary--bad"}`}>
        {good ? <CheckCircle2 size={15} aria-hidden="true" /> : <AlertCircle size={15} aria-hidden="true" />}
        {runSummary(run)}
      </p>
      {run.printed ? <pre className="test-printed">{run.printed}</pre> : null}
      {run.status === "ok" || run.tests.some((t) => t.status !== "not-run") ? (
        <ul>
          {shown.map((t, i) => (
            <Outcome key={i} test={t} />
          ))}
          {hidden.length > 0 && !showHidden ? (
            <li className="test-outcome test-outcome--hidden">
              {passed} of {total} hidden tests passed. What&apos;s in them shows once you stop the interview.
            </li>
          ) : null}
          {showHidden ? hidden.map((t, i) => <Outcome key={`hidden-${i}`} test={t} />) : null}
        </ul>
      ) : null}
    </div>
  );
}
