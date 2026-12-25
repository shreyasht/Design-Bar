import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useSettings } from "../../app/providers/SettingsProvider";
import type { CodeKind, CodingProblem, SessionKind } from "../../entities/coding";
import { normalizeTargetLevel, type TargetLevel } from "../../entities/settings/model/types";
import { DESIGN_PROBLEMS, PROBLEMS, type BuiltInProblem } from "../../features/coding";
import { QUESTIONS, type SampleQuestion } from "../../features/questions";
import { LevelDialog } from "../../features/settings";
import { Button } from "../../shared/components/ui/button";
import { Input } from "../../shared/components/ui/input";
import { useBackClosesDialog } from "../../shared/lib/backButton";
import { findNumbered } from "../../shared/lib/findNumbered";
import { KindIcon } from "../../widgets/KindIcon";

/** Every question starts with "Design", so the list leaves it out. */
const aboutQuestion = (q: SampleQuestion) => q.full.replace(/^Design (.)/, (_, first: string) => first.toUpperCase());
/** The first sentence of the statement. */
const aboutProblem = (p: BuiltInProblem) => (/^.*?[.](?=\s)/.exec(p.statement)?.[0] ?? p.statement).replace(/`/g, "");

type ListProps<T> = {
  kind: SessionKind;
  title: string;
  all: T[];
  about: (item: T) => string;
  textOf: (item: T) => string;
  /** Shown at the end of the row. */
  tag: (item: T) => React.ReactNode;
  placeholder: string;
  onGoHome: () => void;
  onStart: (item: T, level: TargetLevel) => Promise<void>;
};

/** Every problem of one kind, by number, with a search. */
function ProblemsPage<T extends { number: number; title: string }>({ kind, title, all, about, textOf, tag, placeholder, onGoHome, onStart }: ListProps<T>) {
  const { settings } = useSettings();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<T>();
  useBackClosesDialog(Boolean(picked));
  const found = findNumbered(all, search, textOf);

  return (
    <div className="home-page" data-kind={kind}>
      <header className="home-header">
        <div className="home-title">
          <KindIcon kind={kind} />
          <h1>{title}</h1>
          <p>{all.length > 1 ? `Pick one of ${all.length} to start an interview.` : "Pick it to start an interview."}</p>
        </div>
        <div className="home-header-actions">
          <Button variant="outline" onClick={onGoHome}>
            <ChevronLeft size={15} /> Home
          </Button>
        </div>
      </header>

      <section className="home-card">
        <Input
          type="search"
          className="ui-input problems-search"
          placeholder={placeholder}
          aria-label="Search problems"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {found.length ? (
          <ul className="problems">
            {found.map((item) => (
              <li key={item.number}>
                <button type="button" onClick={() => setPicked(item)}>
                  <span className="problem-number">{item.number}</span>
                  <span className="problem-main">
                    <strong>{item.title}</strong>
                    <span>{about(item)}</span>
                  </span>
                  {tag(item)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="home-empty">No problem matches that. Try a shorter word.</p>
        )}
      </section>

      {picked ? (
        <LevelDialog
          kind={kind}
          title={picked.title}
          usual={normalizeTargetLevel(settings.targetLevel)}
          interviewerName={settings.interviewerName || "Hobbs"}
          onCancel={() => setPicked(undefined)}
          onPick={(level) => onStart(picked, level)}
        />
      ) : null}
    </div>
  );
}

export function DesignProblemsPage(props: { onGoHome: () => void; onStart: (question: SampleQuestion, level: TargetLevel) => Promise<void> }) {
  return (
    <ProblemsPage
      {...props}
      kind="system-design"
      title="System design problems"
      all={QUESTIONS}
      about={aboutQuestion}
      textOf={(q) => `${q.title} ${q.topic} ${q.full}`}
      tag={(q) => <span className="problem-topic">{q.topic}</span>}
      placeholder="Search by name, topic or number"
    />
  );
}

type CodeProblemsProps = {
  kind: CodeKind;
  onGoHome: () => void;
  onStart: (problem: CodingProblem, level: TargetLevel) => Promise<void>;
};

/** Coding, and low-level design. */
export function CodeProblemsPage(props: CodeProblemsProps) {
  const coding = props.kind === "coding";
  return (
    <ProblemsPage<BuiltInProblem>
      {...props}
      title={coding ? "Coding problems" : "Low-level design problems"}
      all={coding ? PROBLEMS : DESIGN_PROBLEMS}
      about={aboutProblem}
      // What kind of problem it is would be a hint, so there's no topic to search by.
      textOf={(p) => `${p.title} ${p.difficulty} ${p.statement}`}
      tag={(p) => <span className={`problem-difficulty problem-difficulty--${p.difficulty?.toLowerCase()}`}>{p.difficulty}</span>}
      placeholder="Search by name, difficulty or number"
    />
  );
}
