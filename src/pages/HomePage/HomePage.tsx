import { useEffect, useMemo, useState } from "react";
import { Blocks, CheckCircle2, CircleDashed, ClipboardList, ClipboardPaste, Clock3, Code2, List, Mic, Network, Play, Plus, Settings, Shuffle, Smartphone } from "lucide-react";
import { Button } from "../../shared/components/ui/button";
import { JudgeReportDialog } from "../../features/judge";
import { PhoneReviewDialog } from "../../features/phone";
import { LevelDialog, SettingsDialog } from "../../features/settings";
import { useSettings } from "../../app/providers/SettingsProvider";
import type { CanvasMeta } from "../../entities/canvas";
import { SESSION_KIND_LABELS, type CodingProblem, type SessionKind } from "../../entities/coding";
import type { JudgeReport, RecordingSummary } from "../../entities/recording";
import { loadChatDraft, loadRecordingDraft } from "../../shared/lib/storage/sessionDrafts";
import { formatDuration } from "../../shared/utils/utils";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import { useBackClosesDialog } from "../../shared/lib/backButton";
import { restoreFromBackup } from "../../shared/lib/storage/restoreBackup";
import { normalizeTargetLevel, type TargetLevel } from "../../entities/settings/model/types";
import { QUESTIONS } from "../../features/questions";
import { DESIGN_PROBLEMS, PROBLEMS, PasteQuestionDialog, setUpPasted } from "../../features/coding";
import { areaTrends, type AreaTrend, type JudgedInterview } from "./areaTrends";

export const NEW_INTERVIEW_PREFIX = "New interview";

type SessionStatus = "in-progress" | "completed" | "recorded" | "not-started";

type SessionRow = {
  canvas: CanvasMeta;
  title: string;
  status: SessionStatus;
  score?: number;
  verdict?: string;
  level?: string;
  lastActivity: string;
  recordings: number;
  durationMs?: number;
  extensions?: number;
  /** What a click opens: the latest scorecard once the interview is finished and scored, otherwise the interview. */
  scorecard?: { sessionId: string; report: JudgeReport };
};

type ScorePoint = { date: string; score: number; title: string };
type HomeData = { rows: SessionRow[]; points: ScorePoint[]; judged: JudgedInterview[] };
type AllData = Record<SessionKind, HomeData>;

const KIND_KEY = "solve-out-loud.home.kind";

const STATUS_LABEL: Record<SessionStatus, string> = {
  "in-progress": "In progress",
  completed: "Completed",
  recorded: "Recorded, not scored",
  "not-started": "Not started",
};

/** Everything the dashboard shows, kept apart by kind of interview: their scores don't compare. */
export async function loadSessions(): Promise<AllData> {
  const { canvases } = await window.canvasAPI.list();
  const of = (kind: SessionKind) => loadKind(canvases.filter((c) => (c.kind ?? "system-design") === kind));
  const [design, coding, lowLevel] = await Promise.all([of("system-design"), of("coding"), of("low-level-design")]);
  return { "system-design": design, coding, "low-level-design": lowLevel };
}

async function loadKind(canvases: CanvasMeta[]): Promise<HomeData> {
  const interviews: JudgedInterview[] = [];
  const rows = await Promise.all(
    canvases.map(async (canvas): Promise<SessionRow> => {
      const [recordings, chat, draft] = await Promise.all([
        window.recordingAPI.list(canvas.id).catch(() => [] as RecordingSummary[]),
        loadChatDraft(canvas.id),
        loadRecordingDraft(canvas.id),
      ]);
      const reports = await Promise.all(
        recordings.map(async (r) => ({
          summary: r,
          report: (await window.recordingAPI.loadJudge(canvas.id, r.sessionId).catch(() => null)) as JudgeReport | null,
        })),
      );
      const judged = reports.filter((r) => r.report && typeof r.report.overallScore === "number");
      const title = chat?.interviewQuestion?.trim() || canvas.name;
      for (const j of judged) {
        interviews.push({ date: j.summary.endedAt || j.report!.judgedAt, title, report: j.report! });
      }
      // Recordings come newest first.
      const latestJudged = judged[0];
      const status: SessionStatus = draft
        ? "in-progress"
        : latestJudged
          ? "completed"
          : recordings.length > 0
            ? "recorded"
            : "not-started";
      return {
        canvas,
        title,
        status,
        score: latestJudged?.report?.overallScore,
        verdict: latestJudged?.report?.levelVerdict,
        level: latestJudged?.report?.targetLevel,
        lastActivity: [canvas.updatedAt, recordings[0]?.endedAt, chat?.savedAt]
          .filter(Boolean)
          .sort()
          .pop() as string,
        recordings: recordings.length,
        durationMs: (latestJudged?.summary ?? recordings[0])?.durationMs,
        extensions: latestJudged?.report?.timeExtensions,
        scorecard:
          status === "completed" ? { sessionId: latestJudged.summary.sessionId, report: latestJudged.report! } : undefined,
      };
    }),
  );
  rows.sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
  interviews.sort((a, b) => a.date.localeCompare(b.date));
  const points = interviews.map(({ date, title, report }) => ({ date, title, score: report.overallScore }));
  return { rows, points, judged: interviews };
}

function ScoreChart({ points }: { points: ScorePoint[] }) {
  if (points.length === 0) {
    return <p className="home-empty">Your scores show up here after the judge scores an interview.</p>;
  }
  const width = 640;
  const height = 180;
  const pad = { left: 28, right: 12, top: 12, bottom: 26 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (score: number) => pad.top + innerH - ((score - 1) / 4) * innerH;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  return (
    <svg className="home-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Interview scores over time">
      {[1, 2, 3, 4, 5].map((s) => (
        <g key={s}>
          <line x1={pad.left} x2={width - pad.right} y1={y(s)} y2={y(s)} className="home-chart-grid" />
          <text x={pad.left - 8} y={y(s) + 4} className="home-chart-label" textAnchor="end">
            {s}
          </text>
        </g>
      ))}
      <line x1={pad.left} x2={width - pad.right} y1={y(3)} y2={y(3)} className="home-chart-bar" />
      <defs>
        <linearGradient id="home-chart-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="home-chart-fill-top" />
          <stop offset="1" className="home-chart-fill-bottom" />
        </linearGradient>
      </defs>
      <path d={`${path} L${x(points.length - 1).toFixed(1)},${y(1)} L${x(0).toFixed(1)},${y(1)} Z`} className="home-chart-area" />
      <path d={path} className="home-chart-line" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.score)} r={4.5} className="home-chart-dot">
            <title>{`${p.title}: ${p.score}/5 on ${new Date(p.date).toLocaleDateString()}`}</title>
          </circle>
          <text x={x(i)} y={height - 8} className="home-chart-label" textAnchor="middle">
            {new Date(p.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** One area's scores as a small line, on the same 1 to 5 scale as every other area. */
function AreaChart({ trend }: { trend: AreaTrend }) {
  const { name, points, latest, previous } = trend;
  const width = 200;
  const height = 56;
  const pad = 7;
  const x = (i: number) => (points.length === 1 ? width / 2 : pad + (i / (points.length - 1)) * (width - 2 * pad));
  const y = (score: number) => height - pad - ((score - 1) / 4) * (height - 2 * pad);
  const change = previous === undefined || previous === latest ? "" : latest > previous ? `up from ${previous}` : `down from ${previous}`;
  return (
    <li className="home-area">
      <div className="home-area-head">
        <span className="home-area-name">{name}</span>
        <span className="home-area-score">
          {latest}/5 {change ? <span className="home-area-change">{change}</span> : null}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${name}: ${points.map((p) => p.score).join(", ")} out of 5`}>
        <line x1={0} x2={width} y1={y(3)} y2={y(3)} className="home-chart-bar" />
        <path d={points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ")} className="home-chart-line" />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.score)} r={4} className={p.olderJudge ? "home-chart-dot home-chart-dot--older" : "home-chart-dot"}>
            <title>{`${p.title}: ${p.score}/5 on ${new Date(p.date).toLocaleDateString()}${p.olderJudge ? " (earlier judge)" : ""}`}</title>
          </circle>
        ))}
      </svg>
    </li>
  );
}

function AreaCharts({ judged }: { judged: JudgedInterview[] }) {
  const trends = useMemo(() => areaTrends(judged), [judged]);
  if (trends.length === 0) return <p className="home-empty">Each area gets its own line here after the judge scores an interview.</p>;
  return (
    <>
      <p className="home-hint">
        The areas to work on come first. The dashed line is 3, the bar for your target level.
        {trends.some((t) => t.points.some((p) => p.olderJudge))
          ? " Hollow dots are from the earlier judge: open that recording and choose Judge again to compare fairly."
          : ""}
      </p>
      <ul className="home-areas">
        {trends.map((t) => (
          <AreaChart key={t.name} trend={t} />
        ))}
      </ul>
    </>
  );
}

type Props = {
  onOpenSession: (canvasId: string, kind?: SessionKind) => void;
  /** Start a system design interview without a question yet. */
  onNewSession: (level: TargetLevel) => Promise<void>;
  /** Open the list of system design problems. */
  onBrowseProblems: () => void;
  /** Start a coding or low-level design interview on this problem. */
  onStartCoding: (problem: CodingProblem, level: TargetLevel) => Promise<void>;
};

/** Start page: past interviews, whether each finished, scores, and the trend over time. */
export function HomePage({ onOpenSession, onNewSession, onBrowseProblems, onStartCoding }: Props) {
  const { settings, updateSettings } = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [all, setAll] = useState<AllData>();
  const [kind, setKind] = useState<SessionKind>(() => {
    const last = localStorage.getItem(KIND_KEY) as SessionKind;
    return last in SESSION_KIND_LABELS ? last : "system-design";
  });
  const [pasting, setPasting] = useState(false);
  /** Picked, and waiting for its level. */
  const [starting, setStarting] = useState<{ title: string; start: (level: TargetLevel) => Promise<void> }>();
  const data = all?.[kind];
  const [error, setError] = useState<string>();
  const [restoreNote, setRestoreNote] = useState<string>();
  const [restoring, setRestoring] = useState(false);
  const [openCard, setOpenCard] = useState<{ row: SessionRow; report: JudgeReport; question?: string }>();
  useBackClosesDialog(settingsOpen || phoneOpen || pasting || Boolean(starting) || Boolean(openCard));

  const reload = () =>
    loadSessions()
      .then(setAll)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load your sessions"));

  async function handleRestore(auto = false) {
    setRestoring(true);
    try {
      const result = await restoreFromBackup();
      if (result.restored > 0) {
        setRestoreNote(
          `Restored ${result.restored} interview${result.restored === 1 ? "" : "s"} and ${result.recordings} recording${result.recordings === 1 ? "" : "s"} from your backup folder.`,
        );
      } else if (!auto) {
        setRestoreNote(
          result.found > 0
            ? "Everything in your backup folder is already here."
            : "Your backup folder has no interviews yet.",
        );
      }
      await reload();
    } catch (err) {
      if (!auto) setRestoreNote(err instanceof Error ? err.message : "Couldn't restore from the backup folder.");
    } finally {
      setRestoring(false);
    }
  }

  useEffect(() => {
    void (async () => {
      const loaded = await loadSessions().catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load your sessions");
        return undefined;
      });
      if (loaded) setAll(loaded);
      // A fresh browser (or cleared site data): bring interviews back from the disk backup.
      if (LOCAL_AI && settings.backupEnabled && loaded && Object.values(loaded).every((k) => k.rows.length === 0)) {
        await handleRestore(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chooseKind(next: SessionKind) {
    localStorage.setItem(KIND_KEY, next);
    setKind(next);
  }

  async function openRow(row: SessionRow) {
    if (!row.scorecard) return onOpenSession(row.canvas.id, row.canvas.kind);
    const { sessionId, report } = row.scorecard;
    // The question is kept with the recording. Without it the scorecard still shows everything else.
    const recording = await window.recordingAPI.load(row.canvas.id, sessionId).catch(() => undefined);
    setOpenCard({ row, report, question: recording?.question });
  }

  function startCoding(problem: CodingProblem) {
    setStarting({ title: problem.title, start: (level) => onStartCoding(problem, level) });
  }

  /** A problem you haven't done yet, or any once you've done them all. */
  function surpriseMe() {
    const done = new Set(all?.coding.rows.map((r) => r.title));
    const left = PROBLEMS.filter((p) => !done.has(p.title));
    const from = left.length ? left : PROBLEMS;
    startCoding(from[Math.floor(Math.random() * from.length)]);
  }

  const stats = useMemo(() => {
    const rows = data?.rows ?? [];
    const scores = (data?.points ?? []).map((p) => p.score);
    const last5 = scores.slice(-5);
    return {
      completed: rows.filter((r) => r.status === "completed").length,
      total: rows.length,
      average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : undefined,
      recent: last5.length ? last5.reduce((a, b) => a + b, 0) / last5.length : undefined,
      best: scores.length ? Math.max(...scores) : undefined,
    };
  }, [data]);

  return (
    <div className="home-page">
      <header className="home-header">
        <div>
          <h1>{settings.appName || "Solve Out Loud"}</h1>
          <p>Interview practice, graded for the level you pick.</p>
        </div>
        <div className="home-header-actions">
          <Button variant="outline" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <Settings size={16} />
          </Button>
          {LOCAL_AI ? (
            <Button variant="outline" onClick={() => setPhoneOpen(true)}>
              <Smartphone size={15} /> Scorecards on your phone
            </Button>
          ) : null}
          {LOCAL_AI ? (
            <Button variant="outline" onClick={() => void handleRestore()} disabled={restoring}>
              {restoring ? "Restoring…" : "Restore from backup"}
            </Button>
          ) : null}
        </div>
      </header>

      {error ? <p className="home-error">{error}</p> : null}
      {restoreNote ? <p className="home-hint">{restoreNote}</p> : null}

      <div className="home-kinds" role="group" aria-label="Kind of interview">
        <button type="button" aria-pressed={kind === "system-design"} onClick={() => chooseKind("system-design")}>
          <Network size={20} aria-hidden="true" />
          <span>
            <strong>System design</strong>
            Draw and defend a design with {settings.interviewerName || "Hobbs"}
          </span>
        </button>
        <button type="button" aria-pressed={kind === "coding"} onClick={() => chooseKind("coding")}>
          <Code2 size={20} aria-hidden="true" />
          <span>
            <strong>Coding</strong>
            Solve a problem in Java while {settings.interviewerName || "Hobbs"} watches and asks
          </span>
        </button>
        <button type="button" aria-pressed={kind === "low-level-design"} onClick={() => chooseKind("low-level-design")}>
          <Blocks size={20} aria-hidden="true" />
          <span>
            <strong>Low-level design</strong>
            Design the classes, build them in Java with an AI partner, then take a change
          </span>
        </button>
      </div>

      {kind === "coding" ? (
        <section className="home-card">
          <div className="home-card-head">
            <h2>Start a coding interview</h2>
            <Button variant="outline" onClick={() => setPasting(true)}>
              <ClipboardPaste size={15} /> Paste your own question
            </Button>
            <Button onClick={surpriseMe}>
              <Shuffle size={15} /> Surprise me
            </Button>
          </div>
          <div className="home-samples">
            {PROBLEMS.map((p) => (
              <button key={p.id} type="button" className="home-sample" onClick={() => startCoding(p)}>
                {p.title} <span className={`problem-difficulty problem-difficulty--${p.difficulty?.toLowerCase()}`}>{p.difficulty}</span>
              </button>
            ))}
          </div>
        </section>
      ) : kind === "low-level-design" ? (
        <section className="home-card">
          <h2>Start a low-level design interview</h2>
          <p className="home-hint">You decide which classes there are. The tests only use one of them, and partway through the requirements change.{settings.enableAiPartner ? " Your AI partner asks questions and writes the code you guide it to, but leaves the design to you." : ""}</p>
          <div className="home-samples">
            {DESIGN_PROBLEMS.map((p) => (
              <button key={p.id} type="button" className="home-sample" onClick={() => startCoding(p)}>
                {p.title} <span className={`problem-difficulty problem-difficulty--${p.difficulty?.toLowerCase()}`}>{p.difficulty}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="home-card">
          <div className="home-card-head">
            <h2>Start a system design interview</h2>
            <Button variant="outline" onClick={() => setStarting({ title: "A new interview", start: onNewSession })}>
              <Plus size={16} /> New interview
            </Button>
            <Button onClick={onBrowseProblems}>
              <List size={16} /> Browse problems
            </Button>
          </div>
          <p className="home-hint">Pick from {QUESTIONS.length} problems, or use New interview to get a fresh question.</p>
        </section>
      )}

      <section className="home-stats">
        <div className="home-stat">
          <span className="home-stat-value">
            {stats.completed}/{stats.total}
          </span>
          <span className="home-stat-label">Interviews completed</span>
        </div>
        <div className="home-stat">
          <span className="home-stat-value">{stats.recent != null ? stats.recent.toFixed(1) : "–"}</span>
          <span className="home-stat-label">Average of last 5 scores</span>
        </div>
        <div className="home-stat">
          <span className="home-stat-value">{stats.average != null ? stats.average.toFixed(1) : "–"}</span>
          <span className="home-stat-label">Average score overall</span>
        </div>
        <div className="home-stat">
          <span className="home-stat-value">{stats.best ?? "–"}</span>
          <span className="home-stat-label">Best score</span>
        </div>
      </section>

      <section className="home-card">
        <h2>Scores over time</h2>
        <p className="home-hint">3 means you met the bar for your target level.</p>
        {data ? <ScoreChart points={data.points} /> : <p className="home-empty">Loading…</p>}
      </section>

      <section className="home-card">
        <h2>Scores by area</h2>
        {data ? <AreaCharts judged={data.judged} /> : <p className="home-empty">Loading…</p>}
      </section>

      <section className="home-card">
        <h2>Your {SESSION_KIND_LABELS[kind].toLowerCase()} interviews</h2>
        {!data ? (
          <p className="home-empty">Loading…</p>
        ) : data.rows.length === 0 ? (
          <p className="home-empty">No interviews yet. Start one above.</p>
        ) : (
          <ul className="home-sessions">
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

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settings}
        onUpdateSettings={updateSettings}
      />

      {phoneOpen ? (
        <PhoneReviewDialog backupDir={settings.backupDir} backupEnabled={settings.backupEnabled} onClose={() => setPhoneOpen(false)} />
      ) : null}

      {openCard ? (
        <JudgeReportDialog
          report={openCard.report}
          canvasName={openCard.row.title}
          durationMs={openCard.row.durationMs ?? 0}
          question={openCard.question}
          onClose={() => setOpenCard(undefined)}
          openInterview={{
            label: (openCard.row.canvas.kind ?? "system-design") === "system-design" ? "Open the question and your design" : "Open the problem and your code",
            onClick: () => onOpenSession(openCard.row.canvas.id, openCard.row.canvas.kind),
          }}
        />
      ) : null}

      {pasting ? (
        <PasteQuestionDialog
          onCancel={() => setPasting(false)}
          onSubmit={async (statement) => {
            startCoding(await setUpPasted(settings.openRouterApiKey, settings.fastModel, statement));
            setPasting(false);
          }}
        />
      ) : null}

      {starting ? (
        <LevelDialog
          title={starting.title}
          usual={normalizeTargetLevel(settings.targetLevel)}
          interviewerName={settings.interviewerName || "Hobbs"}
          onCancel={() => setStarting(undefined)}
          onPick={starting.start}
        />
      ) : null}
    </div>
  );
}
