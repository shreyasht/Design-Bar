import { formatDuration } from "../../../shared/utils/utils";
import { CheckCircle2, CircleDashed, CircleDot, TrendingUp, X } from "lucide-react";
import { themeOf, type StoryPart, type ToldStory } from "../../../entities/leadership";
import type { JudgeObservation, JudgeReport as JudgeReportType, StrongAnswerPoint, ToImprove } from "../model/types";
import { Button } from "../../../shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../shared/components/ui/dialog";

type JudgeReportProps = {
  report: JudgeReportType;
  canvasName: string;
  durationMs: number;
  question?: string;
  onClose: () => void;
  /** Where the report opens on its own, the way on to the interview behind it. */
  openInterview?: { label: string; onClick: () => void };
};

function scoreColor(score: number) {
  if (score <= 2) return "#ff6b6b";
  if (score === 3) return "#ffd43b";
  return "#69db7c";
}

function ScoreBar({ score }: { score: number }) {
  return (
    <div className="judge-score-bar">
      {Array.from({ length: 5 }, (_, i) => (
        <div
          key={i}
          className={`judge-score-block ${i < score ? "judge-score-block--filled" : ""}`}
          style={
            {
              "--si": i,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

const SPEAKER = { candidate: "You", interviewer: "Interviewer", canvas: "Canvas", code: "Code", tests: "Test run", partner: "AI partner" };

/** The words from the recording behind a claim, with who said them and when. */
function Quote({ of: { quote, source, atMs } }: { of: JudgeObservation }) {
  if (!quote) return null;
  return (
    <blockquote className="judge-quote">
      “{quote}”
      <span className="judge-quote-source">
        {source ? SPEAKER[source] : ""}
        {atMs !== undefined ? ` at ${formatDuration(atMs)}` : ""}
      </span>
    </blockquote>
  );
}

function Improvement({ item }: { item: ToImprove }) {
  return (
    <li className="judge-point">
      <strong>{item.title}.</strong> {item.note}
      <Quote of={item} />
      <p className="judge-how"><strong>Next time:</strong> {item.how}</p>
      {item.say ? <p className="judge-how"><strong>You could say:</strong> “{item.say}”</p> : null}
      {item.read.length > 0 ? (
        <p className="judge-how">
          <strong>Read:</strong>{" "}
          {item.read.map((link, i) => (
            <span key={link.url}>
              {i > 0 ? "; " : ""}
              <a href={link.url} target="_blank" rel="noreferrer">{link.title}</a> ({link.source})
            </span>
          ))}
        </p>
      ) : null}
    </li>
  );
}

function StoryRow({ label, part, missing }: { label: string; part?: StoryPart; missing: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{part ? <Quote of={{ note: "", ...part }} /> : <span className="judge-hint">{missing}</span>}</dd>
    </div>
  );
}

/** One story from a leadership round, in your own words. */
function Story({ story }: { story: ToldStory }) {
  return (
    <li className="judge-dimension judge-story">
      <div className="judge-dimension-header">
        <span className="judge-dimension-name">{story.title}</span>
        <span className="judge-runs">{story.themes.map((id) => themeOf(id).title).join(" · ")}</span>
        <ScoreBar score={story.strength} />
      </div>
      <dl>
        <StoryRow label="Situation" part={story.situation} missing="You didn't say what was going on." />
        <StoryRow label="What you did" part={story.did} missing="You didn't say what you did yourself." />
        <StoryRow label="Result" part={story.result} missing="You didn't say how it ended." />
      </dl>
      {story.fix ? <p className="judge-how"><strong>Next time:</strong> {story.fix}</p> : null}
    </li>
  );
}

const POINT_LABEL = { covered: "Covered", partly: "Partly", missed: "Missed" };

function PointIcon({ status }: { status: StrongAnswerPoint["status"] }) {
  const Icon = status === "covered" ? CheckCircle2 : status === "partly" ? CircleDot : CircleDashed;
  return <Icon size={14} aria-label={POINT_LABEL[status]} className={`judge-point-icon judge-point-icon--${status}`} />;
}

/** "3, 3, 4" when the runs differed; nothing when they agreed. */
function spread(scores: number[] | undefined): string {
  return scores && new Set(scores).size > 1 ? scores.join(", ") : "";
}

export function JudgeReportDialog({ report, canvasName, durationMs, question, onClose, openInterview }: JudgeReportProps) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="judge-report" overlayClassName="judge-report-overlay" showClose={false}>
        <DialogHeader className="judge-report-header">
          <div className="judge-report-header-text">
            <p className="eyebrow">Judge Report</p>
            <DialogTitle>{canvasName}</DialogTitle>
            <DialogDescription className="sr-only">
              Judge evaluation report for {canvasName}.
            </DialogDescription>
            <div className="detail-meta">
              <span>{formatDuration(durationMs)}</span>
              <span className="judge-model-name">{report.model}</span>
              {report.targetLevel && <span>Graded as: {report.targetLevel}</span>}
              {report.runScores && (
                <span>
                  Middle of {report.runScores.length} judging run{report.runScores.length === 1 ? "" : "s"}
                  {spread(report.runScores) ? ` (${spread(report.runScores)})` : ""}
                </span>
              )}
              {report.timeExtensions != null && (
                <span>
                  Time extensions: {report.timeExtensions}/2
                  {report.plannedMinutes ? ` (planned ${report.plannedMinutes} min)` : ""}
                </span>
              )}
            </div>
          </div>
          <div className="judge-report-header-right">
            <div
              className={`judge-overall-score judge-overall-score--${report.overallScore}`}
            >
              {report.overallScore}/5
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close judge report"
              title="Close"
            >
              <X aria-hidden="true" size={16} />
            </Button>
          </div>
        </DialogHeader>

        <div className="judge-report-body">
          {report.levelVerdict && (
            <section className="judge-section">
              <h3>Verdict{report.targetLevel ? ` (${report.targetLevel})` : ""}</h3>
              <p className="judge-question">{report.levelVerdict}</p>
            </section>
          )}

          {question && (
            <section className="judge-section">
              <h3>Question</h3>
              <p className="judge-question judge-question--asked">{question}</p>
            </section>
          )}

          {report.wentWell?.length ? (
            <section className="judge-section">
              <div className="judge-column judge-strengths">
                <h3><CheckCircle2 size={13} className="judge-icon" />What went well</h3>
                <ul>
                  {report.wentWell.map((w) => (
                    <li key={w.title} className="judge-point">
                      <strong>{w.title}.</strong> {w.note}
                      <Quote of={w} />
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}

          {report.toImprove?.length ? (
            <section className="judge-section">
              <div className="judge-column judge-improvements">
                <h3><TrendingUp size={13} className="judge-icon" />What went wrong, and how to improve</h3>
                <p className="judge-hint">Fix these first next time:</p>
                <ol>{report.toImprove.slice(0, 3).map((i) => <Improvement key={i.title} item={i} />)}</ol>
                {report.toImprove.length > 3 ? (
                  <>
                    <p className="judge-hint">Also worth working on:</p>
                    <ul>{report.toImprove.slice(3).map((i) => <Improvement key={i.title} item={i} />)}</ul>
                  </>
                ) : null}
              </div>
            </section>
          ) : null}

          {report.stories?.length ? (
            <section className="judge-section">
              <h3>Your stories</h3>
              <p className="judge-hint">In your own words. 3 or more would hold up at this level.</p>
              <ul className="judge-dimensions judge-stories">
                {report.stories.map((story) => <Story key={story.title} story={story} />)}
              </ul>
            </section>
          ) : null}

          <section className="judge-section">
            <h3>Dimensions</h3>
            {report.runScores && (
              <p className="judge-hint">
                Each quote was found in your recording.
                {report.removedClaims
                  ? ` ${report.removedClaims} claim${report.removedClaims === 1 ? " was" : "s were"} left out because the recording didn't back ${report.removedClaims === 1 ? "it" : "them"} up.`
                  : ""}
              </p>
            )}
            <div className="judge-dimensions">
              {report.dimensions.map((dim, index) => (
                <div key={dim.name} className="judge-dimension" style={{ '--i': index } as React.CSSProperties}>
                  <div className="judge-dimension-header">
                    <span className="judge-dimension-name">{dim.name}</span>
                    {spread(dim.runScores) && <span className="judge-runs">runs: {spread(dim.runScores)}</span>}
                    <ScoreBar score={dim.score} />
                  </div>
                  {dim.unproven && (
                    <p className="judge-hint">No quote for this score checked out, so take it with a pinch of salt.</p>
                  )}
                  <ul className="judge-dimension-observations">
                    {dim.observations.map((obs, j) => (
                      <li key={j}>
                        {typeof obs === "string" ? obs : obs.note}
                        {typeof obs === "string" ? null : <Quote of={obs} />}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {report.strongAnswer?.length ? (
            <section className="judge-section">
              <h3>
                Compared with a strong answer ({report.strongAnswer.filter((p) => p.status === "covered").length} of{" "}
                {report.strongAnswer.length} covered)
              </h3>
              <ul className="judge-points">
                {report.strongAnswer.map((p) => (
                  <li key={p.point}>
                    <PointIcon status={p.status} />
                    <span>
                      {p.point}
                      {p.atMs !== undefined ? <span className="judge-quote-source"> at {formatDuration(p.atMs)}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {report.toImprove ? null : (
            <section className="judge-section">
              <div className="judge-columns">
                <div className="judge-column judge-strengths">
                  <h3><CheckCircle2 size={13} className="judge-icon" />Strengths</h3>
                  <ul>
                    {report.strengths.map((s, i) => (
                      <li key={i} className="judge-point">{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="judge-column judge-improvements">
                  <h3><TrendingUp size={13} className="judge-icon" />Improvements</h3>
                  <ul>
                    {report.improvements.map((s, i) => (
                      <li key={i} className="judge-point">{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          )}
        </div>

        <DialogFooter className="judge-report-footer">
          {openInterview ? <Button type="button" onClick={openInterview.onClick}>{openInterview.label}</Button> : null}
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
