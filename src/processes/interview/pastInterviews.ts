import type { CanvasMeta } from "../../entities/canvas";
import type { SessionKind } from "../../entities/coding";
import type { JudgeReport, RecordingSummary } from "../../entities/recording";
import { loadChatDraft, loadRecordingDraft } from "../../shared/lib/storage/sessionDrafts";

export type JudgedInterview = {
  /** When the interview took place, so judging it again later doesn't move it. */
  date: string;
  title: string;
  report: JudgeReport;
};

export type SessionStatus = "in-progress" | "completed" | "recorded" | "not-started";

export type SessionRow = {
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

export type ScorePoint = { date: string; score: number; title: string };
type KindData = { rows: SessionRow[]; points: ScorePoint[]; judged: JudgedInterview[] };
export type AllInterviews = Record<SessionKind, KindData>;

/** Your interviews with their scores, kept apart by kind of interview: their scores don't compare. */
export async function loadInterviews(): Promise<AllInterviews> {
  const { canvases } = await window.canvasAPI.list();
  const of = (kind: SessionKind) => loadKind(canvases.filter((c) => (c.kind ?? "system-design") === kind));
  const [design, coding, lowLevel, leadership] = await Promise.all([of("system-design"), of("coding"), of("low-level-design"), of("leadership")]);
  return { "system-design": design, coding, "low-level-design": lowLevel, leadership };
}

async function loadKind(canvases: CanvasMeta[]): Promise<KindData> {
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
