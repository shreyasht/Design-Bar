import { chatCompletion } from "../../../shared/lib/ai/chatCompletion";
import type { ChatPicture } from "../../../shared/lib/ai/localMode";
import type { RecordingSession } from "../../../entities/recording";
import type { JudgeStatus } from "../../../entities/recording";
import { buildJudgePrompt } from "../api/buildJudgePrompt";
import type { JudgeReport } from "../model/types";
import { normalizeTargetLevel, targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";

function extractJson(text: string): string {
  const fenceMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
  if (fenceMatch) return fenceMatch[1].trim();
  return text.trim();
}

function validateReport(raw: Record<string, unknown>): raw is Omit<JudgeReport, "sessionId" | "model" | "judgedAt"> {
  return (
    Array.isArray(raw.dimensions) &&
    typeof raw.overallScore === "number"
  );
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
  onStatusChange({ state: "running", sessionId });

  try {
    const messages = buildJudgePrompt(session, level);
    const response = await chatCompletion(apiKey, model, messages, { temperature: 0.3, picture });

    const jsonText = extractJson(response);
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;

    if (!validateReport(parsed)) {
      throw new Error("Invalid judge response: missing required fields (dimensions, overallScore)");
    }

    const report: JudgeReport = {
      sessionId,
      model,
      judgedAt: new Date().toISOString(),
      dimensions: parsed.dimensions,
      overallScore: parsed.overallScore,
      strengths: parsed.strengths as string[],
      improvements: parsed.improvements as string[],
      targetLevel: targetLevelLabels[level],
      ...(session.interview && {
        timeExtensions: session.interview.extensions,
        plannedMinutes: session.interview.baseMinutes,
      }),
      ...(typeof parsed.levelVerdict === "string" && { levelVerdict: parsed.levelVerdict }),
    };

    onStatusChange({ state: "done", sessionId, report });
    return report;
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    onStatusChange({ state: "error", sessionId, error });
    throw err;
  }
}
