import { chatCompletion, type ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import { LOCAL_AI, localModelName, type ChatPicture } from "../../../shared/lib/ai/localMode";
import type { RecordingSession } from "../../../entities/recording";
import type { JudgeStatus } from "../../../entities/recording";
import { strongRoundPoints } from "../api/buildLeadershipJudgePrompt";
import { buildJudgePrompt, buildStrongAnswerPrompt } from "../api/buildJudgePrompt";
import type { JudgeReport } from "../model/types";
import { rubricFor } from "../model/rubric";
import { normalizeTargetLevel, targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import { combineRuns, readRun, type JudgeRun } from "./combineRuns";
import { readInterview } from "./timeline";

/** The same interview is judged this many times, and the middle score wins. */
export const JUDGE_RUNS = 3;

function parseJson(text: string): Record<string, unknown> {
  const fenceMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
  const body = fenceMatch ? fenceMatch[1] : text;
  // Skip any words around the object.
  return JSON.parse(body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1)) as Record<string, unknown>;
}

export async function runJudge(
  apiKey: string,
  model: string,
  session: RecordingSession,
  onStatusChange: (status: JudgeStatus) => void,
  targetLevel?: TargetLevel,
  /** The final canvas as a picture, a backup to the text form in the prompt. */
  picture?: ChatPicture,
): Promise<JudgeReport> {
  const level = normalizeTargetLevel(targetLevel);
  const { sessionId } = session;
  const running = (step: string) => onStatusChange({ state: "running", sessionId, step });
  const ask = async (messages: ChatMessage[], options?: { picture?: ChatPicture }) =>
    parseJson(await chatCompletion(apiKey, model, messages, { temperature: 0.3, ...options }));

  try {
    const interview = readInterview(session);
    const areas = rubricFor(level, session).map((a) => a.name);

    const planned = session.interview?.leadership;
    let points = planned ? strongRoundPoints(planned) : [];
    if (!planned && session.question?.trim()) {
      running("Listing what a strong answer covers");
      try {
        const key = await ask(buildStrongAnswerPrompt(session.question.trim(), level, session.coding));
        points = (Array.isArray(key.points) ? key.points : []).filter((p): p is string => typeof p === "string" && Boolean(p.trim()));
      } catch (err) {
        console.warn("Couldn't list what a strong answer covers; judging without it:", err);
      }
    }

    const messages = buildJudgePrompt(session, interview, points, level);
    let finished = 0;
    running(`Judging ${JUDGE_RUNS} times`);
    const results = await Promise.allSettled(
      Array.from({ length: JUDGE_RUNS }, async (): Promise<JudgeRun> => {
        const run = readRun(await ask(messages, { picture }), interview, areas, points);
        running(`Judging: ${++finished} of ${JUDGE_RUNS} done`);
        return run;
      }),
    );
    const runs = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    // One good run is still a report; the scores say how many there were.
    if (runs.length === 0) throw (results[0] as PromiseRejectedResult).reason;

    const combined = combineRuns(runs, areas, points);
    const report: JudgeReport = {
      sessionId,
      model: LOCAL_AI ? localModelName(model) : model,
      judgedAt: new Date().toISOString(),
      ...combined,
      // The short lists older reports have, kept in step with the detailed feedback.
      strengths: combined.wentWell.map((w) => `${w.title}: ${w.note}`),
      improvements: combined.toImprove.map((i) => `${i.title}: ${i.how}`),
      targetLevel: targetLevelLabels[level],
      ...(session.interview && {
        timeExtensions: session.interview.extensions,
        plannedMinutes: session.interview.baseMinutes,
        personality: session.interview.personality,
      }),
    };

    onStatusChange({ state: "done", sessionId, report });
    return report;
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    onStatusChange({ state: "error", sessionId, error });
    throw err;
  }
}
