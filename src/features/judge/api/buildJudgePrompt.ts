import type { ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import { isLowLevelDesign, type CodingRecord } from "../../../entities/coding";
import type { RecordingSession } from "../../../entities/recording";
import { normalizeTargetLevel, targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import { LEVEL_BARS, barFor, rubricFor } from "../model/rubric";
import { AGENT_READING_LIST, READING_LIST } from "../model/readingList";
import { isAgentQuestion } from "../../../shared/lib/agentQuestion";
import { buildCodingJudgePrompt, buildCodingStrongAnswerPrompt } from "./buildCodingJudgePrompt";
import { buildLeadershipJudgePrompt } from "./buildLeadershipJudgePrompt";
import { buildLowLevelJudgePrompt, buildLowLevelStrongAnswerPrompt } from "./buildLowLevelJudgePrompt";
import { clock, clockText, interviewText, lineText, rubricText, scoringRules, strongAnswerText } from "./judgeText";
import type { Interview, Line } from "../lib/timeline";

/** The answer key is written before the judge sees the interview, so it can't be bent to fit it. */
const STRONG_ANSWER_POINTS = 8;

/** How the shared areas read on a problem about building an AI agent. */
const AGENT_SCORING = `

This question is about building an AI agent. Two areas in the rubric are only for that. Read the others in the same light: a model or tool that fails, and steps that must not happen twice, count under Reliability & Operations; what a task costs in model calls under Cost & Security; slow or limited model calls under Scalability; run state and stored memory under Data & API Design. Count each gap once, in the area it fits best. A plain workflow, or one agent instead of several, is as good as anything fancier if it does the job, and no product or framework is expected.`;

function diagramText({ diagram, strokes }: Interview): string {
  if (diagram.length === 0) return strokes ? `(only ${strokes} freehand marks or loose lines)` : "(nothing drawn)";
  const sections = diagram.map((s) => `${s.title}:\n${s.lines.map((l) => lineText(l, false)).join("\n")}`);
  if (strokes) sections.push(`Also ${strokes} freehand marks or loose lines.`);
  return sections.join("\n\n");
}

export function buildJudgePrompt(
  session: RecordingSession,
  interview: Interview,
  strongAnswer: string[],
  targetLevel?: TargetLevel,
): ChatMessage[] {
  if (session.interview?.leadership) return buildLeadershipJudgePrompt(session, interview, strongAnswer, normalizeTargetLevel(targetLevel));
  if (isLowLevelDesign(session.coding)) return buildLowLevelJudgePrompt(session, interview, strongAnswer, targetLevel);
  if (session.coding) return buildCodingJudgePrompt(session, interview, strongAnswer, targetLevel);
  const level = normalizeTargetLevel(targetLevel);
  const levelLabel = targetLevelLabels[level];
  const areas = rubricFor(level, session);
  const forAgents = isAgentQuestion(session.question);
  const readingList = forAgents ? { ...READING_LIST, ...AGENT_READING_LIST } : READING_LIST;
  const systemMessage = `You are a senior system design interviewer scoring a candidate's high-level design interview from its full record.

The candidate is interviewing for: ${levelLabel}.
${LEVEL_BARS[level]}

What you get:
- The final diagram as text: every box, and which arrow goes from where to where. Go by this. A picture of the same canvas may come with the message; use it only for layout and freehand marks. If there's no picture, the text is complete enough to judge from.
- The whole interview in time order: what the candidate said, what the interviewer said, and what was drawn. Speech was transcribed by a machine, so forgive misheard words. The split into phases was worked out from the words and the clock; if a line plainly belongs elsewhere, go by the line.
- Every line has a number, like L12 (the interview) or D3 (the diagram).${forAgents ? AGENT_SCORING : ""}

Score each area against the written rubric, for this level, not on an absolute scale. Whole numbers from 1 to 5. Start from 3 and ask whether the "meets the bar" text is met: if it is, it's at least 3; if a real part of it isn't, it's 2 or less. Only give 4 or 5 for what the "above the bar" text describes.

The rubric:

${rubricText(areas, level)}

${scoringRules({ levelLabel, areas, strongAnswer, readingList, record: "the diagram", madeBy: "drawn" })}`;

  const userMessage = `## Session: ${session.canvasName || "Untitled"}

- Target level: ${levelLabel}
- Question: ${session.question?.trim() || "(not recorded)"}
- Length: ${clock(session.durationMs)}
${clockText(session, "Curveball")}
${strongAnswerText(strongAnswer)}
## Final diagram

${diagramText(interview)}

## The interview

${interviewText(interview)}

Score it now, as JSON.`;

  return [
    { role: "system", content: systemMessage },
    { role: "user", content: userMessage },
  ];
}

/** Asks what a strong answer covers. The interview itself is left out on purpose. */
export function buildStrongAnswerPrompt(question: string, targetLevel?: TargetLevel, coding?: CodingRecord): ChatMessage[] {
  if (coding && isLowLevelDesign(coding)) return buildLowLevelStrongAnswerPrompt(question, STRONG_ANSWER_POINTS, coding, targetLevel);
  if (coding) return buildCodingStrongAnswerPrompt(question, STRONG_ANSWER_POINTS, targetLevel);
  const level = normalizeTargetLevel(targetLevel);
  return [
    {
      role: "system",
      content: `You write answer keys for system design interviews. Given a question and a level, list the ${STRONG_ANSWER_POINTS} things a strong 45-minute answer covers, most important first. Make them specific to this question, not general advice: name the decision, risk or number that matters here, and leave room for more than one good solution. Each is one plain sentence of at most 25 words. Include the hardest part of this problem, and what this level is expected to add.${
        isAgentQuestion(question)
          ? " It's about building an AI agent, so cover the agent itself and not only the services around it: whichever matter most here of how a run goes and ends, what it may do and for whom, text it can't trust, what a person approves, how quality is measured, and what a task costs."
          : ""
      }

${LEVEL_BARS[level]}

Reply with only this JSON: {"points": [string]}`,
    },
    { role: "user", content: `Level: ${targetLevelLabels[level]}\nQuestion: ${question}` },
  ];
}
