import type { CodingProblem } from "../../../entities/coding";
import { showInput, showValue } from "../lib/runTests";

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

export function ProblemPanel({ problem }: { problem: CodingProblem }) {
  return (
    <section className="problem-panel" aria-label="The question">
      <header>
        <h2>{problem.title}</h2>
        {problem.difficulty ? (
          <span className={`problem-difficulty problem-difficulty--${problem.difficulty.toLowerCase()}`}>{problem.difficulty}</span>
        ) : null}
      </header>
      {problem.statement.split(/\n\s*\n/).map((paragraph, i) => (
        <p key={i}>
          <Prose text={paragraph} />
        </p>
      ))}
      {problem.examples.map((e, i) => (
        <div key={i} className="problem-example">
          <h3>Example {i + 1}</h3>
          <p>
            <code>{showInput(problem, e.args)}</code>
          </p>
          <p>
            gives <code>{showValue(e.expected)}</code>
          </p>
          {e.note ? <p className="problem-note">{e.note}</p> : null}
        </div>
      ))}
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
