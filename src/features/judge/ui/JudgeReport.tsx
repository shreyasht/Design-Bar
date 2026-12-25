import type { ReactNode } from "react";
import { formatDuration } from "../../../shared/utils/utils";
import { CheckCircle2, ChevronRight, CircleDashed, CircleDot, TrendingUp, X } from "lucide-react";
import { themeOf, type StoryPart, type ToldStory } from "../../../entities/leadership";
import { personalityLabels } from "../../../entities/personality";
import type { JudgeObservation, JudgeReport as JudgeReportType, StrongAnswerPoint, ToImprove, WentWell } from "../model/types";
import { shortLine, splitVerdict } from "../lib/shortLine";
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

/** How many points show before the rest go behind a tap. */
const SHOWN = 3;

/** A line that opens to show the rest. */
function Fold({ line, className = "", children }: { line: ReactNode; className?: string; children: ReactNode }) {
  return (
    <details className={`judge-fold ${className}`}>
      <summary>
        {line}
        <ChevronRight aria-hidden="true" size={14} className="judge-fold-chevron" />
      </summary>
      <div className="judge-fold-more">{children}</div>
    </details>
  );
}

/** What went wrong and what to do instead, on one line; the proof and the advice in full behind it. */
function Improvement({ item }: { item: ToImprove }) {
  return (
    <li className="judge-point">
      <Fold line={<span><strong>{item.title}.</strong> {shortLine(item.short ?? item.how)}</span>}>
        <p>{item.note}</p>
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
      </Fold>
    </li>
  );
}

function Strength({ item }: { item: WentWell }) {
  return (
    <li className="judge-point">
      <Fold line={<span><strong>{item.title}.</strong> {shortLine(item.short ?? item.note)}</span>}>
        <p>{item.note}</p>
        <Quote of={item} />
      </Fold>
    </li>
  );
}

/** A point from a report that only has plain text. */
function PlainPoint({ text }: { text: string }) {
  const line = shortLine(text);
  return <li className="judge-point">{line === text.trim() ? line : <Fold line={<span>{line}</span>}><p>{text}</p></Fold>}</li>;
}

function StoryRow({ label, part, missing }: { label: string; part?: StoryPart; missing: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{part ? <Quote of={{ note: "", ...part }} /> : <span className="judge-hint">{missing}</span>}</dd>
    </div>
  );
}

/** One story from a leadership round: its name and strength, and behind them the story in your own words. */
function Story({ story }: { story: ToldStory }) {
  return (
    <li className="judge-dimension judge-story">
      <Fold
        line={
          <span className="judge-dimension-header">
            <span className="judge-dimension-name">{story.title}</span>
            <ScoreBar score={story.strength} />
          </span>
        }
      >
        <p className="judge-hint">{story.themes.map((id) => themeOf(id).title).join(" · ")}</p>
        <dl>
          <StoryRow label="Situation" part={story.situation} missing="You didn't say what was going on." />
          <StoryRow label="What you did" part={story.did} missing="You didn't say what you did yourself." />
          <StoryRow label="Result" part={story.result} missing="You didn't say how it ended." />
        </dl>
        {story.fix ? <p className="judge-how"><strong>Next time:</strong> {story.fix}</p> : null}
      </Fold>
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
  const verdict = report.levelVerdict ? splitVerdict(report.levelVerdict, report.targetLevel) : undefined;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="judge-report" overlayClassName="judge-report-overlay" showClose={false}>
        <DialogHeader className="judge-report-header">
          <div className="judge-report-header-text">
            <p className="eyebrow">{verdict ? `${canvasName} · ` : "Judge report · "}{formatDuration(durationMs)}{report.personality ? ` · ${personalityLabels[report.personality]} interviewer` : ""}</p>
            <DialogTitle>{verdict?.headline ?? canvasName}</DialogTitle>
            {verdict?.reason ? <p className="judge-reason">{verdict.reason}</p> : null}
            <DialogDescription className="sr-only">
              Judge evaluation report for {canvasName}.
            </DialogDescription>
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
          {report.toImprove?.length ? (
            <section className="judge-section judge-column judge-improvements">
              <h3><TrendingUp size={13} className="judge-icon" />Fix these first</h3>
              <ol>{report.toImprove.slice(0, SHOWN).map((i) => <Improvement key={i.title} item={i} />)}</ol>
              {report.toImprove.length > SHOWN ? (
                <Fold className="judge-fold--more" line={<span>{report.toImprove.length - SHOWN} more to work on</span>}>
                  <ul>{report.toImprove.slice(SHOWN).map((i) => <Improvement key={i.title} item={i} />)}</ul>
                </Fold>
              ) : null}
            </section>
          ) : null}

          {report.wentWell?.length ? (
            <section className="judge-section judge-column judge-strengths">
              <h3><CheckCircle2 size={13} className="judge-icon" />What went well</h3>
              <ul>{report.wentWell.slice(0, SHOWN).map((w) => <Strength key={w.title} item={w} />)}</ul>
              {report.wentWell.length > SHOWN ? (
                <Fold className="judge-fold--more" line={<span>{report.wentWell.length - SHOWN} more that went well</span>}>
                  <ul>{report.wentWell.slice(SHOWN).map((w) => <Strength key={w.title} item={w} />)}</ul>
                </Fold>
              ) : null}
            </section>
          ) : null}

          {report.toImprove ? null : (
            <section className="judge-section">
              <div className="judge-columns">
                <div className="judge-column judge-improvements">
                  <h3><TrendingUp size={13} className="judge-icon" />Improvements</h3>
                  <ul>{report.improvements.map((text) => <PlainPoint key={text} text={text} />)}</ul>
                </div>
                <div className="judge-column judge-strengths">
                  <h3><CheckCircle2 size={13} className="judge-icon" />Strengths</h3>
                  <ul>{report.strengths.map((text) => <PlainPoint key={text} text={text} />)}</ul>
                </div>
              </div>
            </section>
          )}

          {report.stories?.length ? (
            <section className="judge-section">
              <h3>Your stories</h3>
              <ul className="judge-dimensions judge-stories">
                {report.stories.map((story) => <Story key={story.title} story={story} />)}
              </ul>
              <p className="judge-hint">3 or more would hold up at this level.</p>
            </section>
          ) : null}

          <section className="judge-section">
            <h3>Score by area</h3>
            <div className="judge-dimensions">
              {report.dimensions.map((dim, index) => (
                <div key={dim.name} className="judge-dimension" style={{ '--i': index } as React.CSSProperties}>
                  <Fold
                    line={
                      <span className="judge-dimension-header">
                        <span className="judge-dimension-name">{dim.name}</span>
                        <ScoreBar score={dim.score} />
                      </span>
                    }
                  >
                    {dim.unproven && (
                      <p className="judge-hint">No quote for this score checked out, so take it with a pinch of salt.</p>
                    )}
                    {spread(dim.runScores) && <p className="judge-hint">The judging runs gave {spread(dim.runScores)}.</p>}
                    <ul className="judge-dimension-observations">
                      {dim.observations.map((obs, j) => (
                        <li key={j}>
                          {typeof obs === "string" ? obs : obs.note}
                          {typeof obs === "string" ? null : <Quote of={obs} />}
                        </li>
                      ))}
                    </ul>
                  </Fold>
                </div>
              ))}
            </div>
          </section>

          <section className="judge-section">
            {report.strongAnswer?.length ? (
              <Fold
                line={
                  <h3>
                    Compared with a strong answer ({report.strongAnswer.filter((p) => p.status === "covered").length} of{" "}
                    {report.strongAnswer.length} covered)
                  </h3>
                }
              >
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
              </Fold>
            ) : null}
            {question ? (
              <Fold line={<h3>Question</h3>}>
                <p className="judge-question judge-question--asked">{question}</p>
              </Fold>
            ) : null}
            <Fold line={<h3>How this was scored</h3>}>
              <ul className="judge-points">
                <li>Judged by {report.model}{report.targetLevel ? `, graded as ${report.targetLevel}` : ""}.</li>
                {report.personality ? (
                  <li>
                    You got the {personalityLabels[report.personality].toLowerCase()} interviewer. The judge isn&apos;t told, and scores the same way whoever you get.
                  </li>
                ) : null}
                {report.runScores ? (
                  <li>
                    Middle of {report.runScores.length} judging run{report.runScores.length === 1 ? "" : "s"}
                    {spread(report.runScores) ? ` (${spread(report.runScores)})` : ""}.
                  </li>
                ) : null}
                {report.timeExtensions != null ? (
                  <li>
                    Time extensions: {report.timeExtensions}/2
                    {report.plannedMinutes ? ` (planned ${report.plannedMinutes} min)` : ""}.
                  </li>
                ) : null}
                {report.runScores ? (
                  <li>
                    Each quote was found in your recording.
                    {report.removedClaims
                      ? ` ${report.removedClaims} claim${report.removedClaims === 1 ? " was" : "s were"} left out because the recording didn't back ${report.removedClaims === 1 ? "it" : "them"} up.`
                      : ""}
                  </li>
                ) : null}
              </ul>
            </Fold>
          </section>
        </div>

        <DialogFooter className="judge-report-footer">
          {openInterview ? <Button type="button" onClick={openInterview.onClick}>{openInterview.label}</Button> : null}
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
