import { useEffect, useRef } from "react";
import type { CodingProblem } from "../../../entities/coding";
import { showInput, showSteps, showValue } from "../lib/runTests";

/** Text with `code` in backticks, one line per line. */
function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <span key={i} className="problem-line">
          {line.split("`").map((part, j) => (j % 2 ? <code key={j}>{part}</code> : part))}
        </span>
      ))}
    </>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n\s*\n/).map((paragraph, i) => (
        <p key={i}>
          <Prose text={paragraph} />
        </p>
      ))}
    </>
  );
}

function Example({ problem, example, title }: { problem: CodingProblem; example: CodingProblem["examples"][number]; title: string }) {
  return (
    <div className="problem-example">
      <h3>{title}</h3>
      {problem.change ? (
        <ol className="problem-steps">
          {showSteps(example).map(({ call, gives }, i) => (
            <li key={i}>
              <code>{call}</code>
              {gives === undefined ? null : (
                <>
                  {" "}
                  gives <code>{gives}</code>
                </>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <>
          <p>
            <code>{showInput(problem, example.args)}</code>
          </p>
          <p>
            gives <code>{showValue(example.expected)}</code>
          </p>
        </>
      )}
      {example.note ? <p className="problem-note">{example.note}</p> : null}
    </div>
  );
}

/** `changed`: the change to a low-level design problem has been given, so it stands on top. */
export function ProblemPanel({ problem, changed = false }: { problem: CodingProblem; changed?: boolean }) {
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (changed) panelRef.current?.scrollTo({ top: 0 });
  }, [changed]);
  const examples = problem.examples.map((e, i) => (
    <Example key={i} problem={problem} example={e} title={problem.examples.length === 1 ? "Example" : `Example ${i + 1}`} />
  ));
  return (
    <section ref={panelRef} className="problem-panel" aria-label="The question">
      <header>
        <h2>{problem.title}</h2>
        {problem.difficulty ? (
          <span className={`problem-difficulty problem-difficulty--${problem.difficulty.toLowerCase()}`}>{problem.difficulty}</span>
        ) : null}
      </header>
      {changed && problem.change ? (
        <div className="problem-change" role="status">
          <h3>What changed</h3>
          <Paragraphs text={problem.change.statement} />
          {examples}
        </div>
      ) : null}
      {changed ? <h3>The brief you started with</h3> : null}
      <Paragraphs text={problem.statement} />
      {changed ? null : examples}
      {problem.constraints.length ? (
        <>
          <h3>Limits</h3>
          <ul>
            {problem.constraints.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      ) : null}
      {!problem.id && problem.call ? (
        <p className="problem-note">The AI read the tests out of your question and added more, so an expected answer can be wrong. Trust the question over a test.</p>
      ) : null}
      {!problem.call ? (
        <p className="problem-note">This question has no tests. Call your code from main and print what comes back.</p>
      ) : null}
    </section>
  );
}
