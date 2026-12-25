import { useState } from "react";
import { CheckCircle2, ChevronLeft, CircleDashed, ClipboardList, Clock3, Mic, Play } from "lucide-react";
import type { SessionKind } from "../../entities/coding";
import type { JudgeReport } from "../../entities/recording";
import { JudgeReportDialog } from "../../features/judge";
import { useInterviews, type SessionRow, type SessionStatus } from "../../processes/interview";
import { Button } from "../../shared/components/ui/button";
import { useBackClosesDialog } from "../../shared/lib/backButton";
import { formatDuration } from "../../shared/utils/utils";
import { KindTabs, useInterviewKind } from "../../widgets/KindTabs";

const STATUS_LABEL: Record<SessionStatus, string> = {
  "in-progress": "In progress",
  completed: "Completed",
  recorded: "Recorded, not scored",
  "not-started": "Not started",
};

const OPEN_LABEL: Record<SessionKind, string> = {
  "system-design": "Open the question and your design",
  coding: "Open the problem and your code",
  "low-level-design": "Open the problem and your code",
  leadership: "Open the round and your notes",
};

type Props = {
  onGoHome: () => void;
  onOpenSession: (canvasId: string, kind?: SessionKind) => void;
};

/** Every interview you've started, newest first: open its scorecard, or go on with it if it isn't finished. */
export function InterviewsPage({ onGoHome, onOpenSession }: Props) {
  const { all, error } = useInterviews();
  const [kind, chooseKind] = useInterviewKind();
  const data = all?.[kind];
  const [openCard, setOpenCard] = useState<{ row: SessionRow; report: JudgeReport; question?: string }>();
  useBackClosesDialog(Boolean(openCard));

  async function openRow(row: SessionRow) {
    if (!row.scorecard) return onOpenSession(row.canvas.id, row.canvas.kind);
    const { sessionId, report } = row.scorecard;
    // The question is kept with the recording. Without it the scorecard still shows everything else.
    const recording = await window.recordingAPI.load(row.canvas.id, sessionId).catch(() => undefined);
    setOpenCard({ row, report, question: recording?.question });
  }

  return (
    <div className="home-page" data-kind={kind}>
      <header className="home-header">
        <h1>Past interviews</h1>
        <div className="home-header-actions">
          <Button variant="outline" onClick={onGoHome}>
            <ChevronLeft size={15} /> Home
          </Button>
        </div>
      </header>

      {error ? <p className="home-error">{error}</p> : null}
      <KindTabs kind={kind} onChoose={chooseKind} />

      <section className="home-card">
        {!data ? (
          <p className="home-empty">Loading…</p>
        ) : data.rows.length === 0 ? (
          <p className="home-empty">No interviews yet. Start one from the home page.</p>
        ) : (
          <ul className="home-sessions home-sessions--page">
            {data.rows.map((row) => (
              <li key={row.canvas.id}>
                <button type="button" className="home-session" onClick={() => void openRow(row)}>
                  <span className={`home-session-status home-session-status--${row.status}`}>
                    {row.status === "completed" ? (
                      <CheckCircle2 size={16} />
                    ) : row.status === "in-progress" ? (
                      <Mic size={16} />
                    ) : row.status === "recorded" ? (
                      <Clock3 size={16} />
                    ) : (
                      <CircleDashed size={16} />
                    )}
                    {STATUS_LABEL[row.status]}
                  </span>
                  <span className="home-session-main">
                    <span className="home-session-title">{row.title}</span>
                    <span className="home-session-meta">
                      {new Date(row.lastActivity).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                      {row.durationMs ? ` · ${formatDuration(row.durationMs)}` : ""}
                      {row.extensions ? ` · extended ${row.extensions}/2` : ""}
                      {row.level ? ` · graded as ${row.level}` : ""}
                    </span>
                    {row.verdict ? <span className="home-session-verdict">{row.verdict}</span> : null}
                  </span>
                  <span className={`home-session-score ${row.score != null ? `home-session-score--${row.score}` : ""}`}>
                    {row.score != null ? `${row.score}/5` : "–"}
                  </span>
                  <span className="home-session-open" aria-hidden="true" title={row.scorecard ? "See your scorecard" : "Open the interview"}>
                    {row.scorecard ? <ClipboardList size={16} /> : <Play size={14} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {openCard ? (
        <JudgeReportDialog
          report={openCard.report}
          canvasName={openCard.row.title}
          durationMs={openCard.row.durationMs ?? 0}
          question={openCard.question}
          onClose={() => setOpenCard(undefined)}
          openInterview={{
            label: OPEN_LABEL[openCard.row.canvas.kind ?? "system-design"],
            onClick: () => onOpenSession(openCard.row.canvas.id, openCard.row.canvas.kind),
          }}
        />
      ) : null}
    </div>
  );
}
