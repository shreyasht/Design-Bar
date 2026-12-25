import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SessionKind } from "../../entities/coding";
import type { JudgeReport } from "../../entities/recording";
import { JudgeReportDialog } from "../../features/judge/ui/JudgeReport";
import { Button } from "../../shared/components/ui/button";
import { formatDuration } from "../../shared/utils/utils";

/** As server/phone-review.mjs sends it. */
type Scorecard = {
  id: string;
  title: string;
  kind: SessionKind;
  date: string;
  durationMs: number;
  question?: string;
  report: JudgeReport;
};

const UNREACHABLE = "Can't reach your computer. Check that both are on the same Wi-Fi, and that this is still switched on in Solve Out Loud.";

/** Scorecards on a phone: enter the code once, then read. The interviews themselves stay on the computer. */
export function ScorecardsPage() {
  const [cards, setCards] = useState<Scorecard[]>();
  const [locked, setLocked] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  // The open scorecard is in the address, so the phone's Back button closes it.
  const [openId, setOpenId] = useState(() => location.hash.slice(1));

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/scorecards");
      setLocked(response.status === 401);
      if (response.ok) setCards((await response.json()) as Scorecard[]);
      else if (response.status !== 401) setError(UNREACHABLE);
    } catch {
      setError(UNREACHABLE);
    }
  }, []);

  useEffect(() => {
    void load();
    const follow = () => setOpenId(location.hash.slice(1));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [load]);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    try {
      const response = await fetch("/api/unlock", { method: "POST", body: code.trim() });
      if (response.ok) await load();
      else setError("That code isn't right. After five wrong ones you'll need to switch this on again on your computer.");
    } catch {
      setError(UNREACHABLE);
    }
  }

  const open = cards?.find((c) => c.id === openId);

  return (
    <div className="home-page scorecards-page">
      <header className="home-header">
        <h1>Scorecards</h1>
      </header>
      {error ? <p className="home-error" role="alert">{error}</p> : null}

      {locked ? (
        <form className="home-card phone-unlock" onSubmit={(e) => void unlock(e)}>
          <label className="field-label">
            The 6-digit code shown in Solve Out Loud on your computer
            <input
              className="ui-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoFocus
            />
          </label>
          <Button type="submit" disabled={code.trim().length !== 6}>Show my scorecards</Button>
        </form>
      ) : null}

      {cards?.length === 0 ? <p className="home-empty">No scored interviews yet. They show up here once the judge has scored one.</p> : null}
      {cards?.length ? (
        <ul className="home-sessions">
          {cards.map(({ id, title, kind, date, durationMs, report }) => (
            <li key={id}>
              <button type="button" className="home-session" onClick={() => (location.hash = id)}>
                <span className="home-session-main">
                  <span className="home-session-title">{title}</span>
                  <span className="home-session-meta">
                    {kind === "coding" ? "Coding" : "System design"} · {new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" })} ·{" "}
                    {formatDuration(durationMs)}
                  </span>
                  {report.levelVerdict ? <span className="home-session-verdict">{report.levelVerdict}</span> : null}
                </span>
                <span className={`home-session-score home-session-score--${report.overallScore}`}>{report.overallScore}/5</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {open ? (
        <JudgeReportDialog
          report={open.report}
          canvasName={open.title}
          durationMs={open.durationMs}
          question={open.question}
          onClose={() => history.back()}
        />
      ) : null}
    </div>
  );
}
