import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useSettings } from "../../app/providers/SettingsProvider";
import { normalizeTargetLevel, type TargetLevel } from "../../entities/settings/model/types";
import { QUESTIONS, findQuestions, type SampleQuestion } from "../../features/questions";
import { LevelDialog } from "../../features/settings";
import { Button } from "../../shared/components/ui/button";
import { Input } from "../../shared/components/ui/input";
import { useBackClosesDialog } from "../../shared/lib/backButton";

type Props = {
  onGoHome: () => void;
  onStart: (question: SampleQuestion, level: TargetLevel) => Promise<void>;
};

/** Every system design problem, by number, with a search. */
export function ProblemsPage({ onGoHome, onStart }: Props) {
  const { settings } = useSettings();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<SampleQuestion>();
  useBackClosesDialog(Boolean(picked));
  const found = findQuestions(search);

  return (
    <div className="home-page">
      <header className="home-header">
        <div>
          <h1>System design problems</h1>
          <p>Pick one of {QUESTIONS.length} to start an interview.</p>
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
          placeholder="Search by name, topic or number"
          aria-label="Search problems"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {found.length ? (
          <ul className="problems">
            {found.map((q) => (
              <li key={q.number}>
                <button type="button" onClick={() => setPicked(q)}>
                  <span className="problem-number">{q.number}</span>
                  <span className="problem-main">
                    <strong>{q.title}</strong>
                    {/* Every question starts with "Design", so the list leaves it out. */}
                    <span>{q.full.replace(/^Design (.)/, (_, first: string) => first.toUpperCase())}</span>
                  </span>
                  <span className="problem-topic">{q.topic}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="home-empty">No problem matches that. Try a shorter word, or start a new interview from the home page to get a fresh question.</p>
        )}
      </section>

      {picked ? (
        <LevelDialog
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
