import type { ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import type { RecordingSession } from "../../../entities/recording";
import { normalizeTargetLevel, targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import { partnerLines, saysSomething } from "../lib/codeLines";
import type { Interview } from "../lib/timeline";
import { CODING_LEVEL_BARS } from "../model/codingRubric";
import { CODING_READING_LIST } from "../model/readingList";
import { rubricFor } from "../model/rubric";
import { clock, clockText, interviewText, rubricText, scoringRules, strongAnswerText } from "./judgeText";

/** The final code as written, with a number on every line that says something. */
export function finalCodeText(session: RecordingSession): string {
  let n = 0;
  const partner = partnerLines(session);
  return (session.coding?.code ?? "")
    .split("\n")
    .map((line) => (saysSomething(line) ? `[C${++n}${partner.has(line.trim()) ? " AI partner" : ""}] ${line}` : line))
    .join("\n")
    .trim();
}

export function buildCodingJudgePrompt(
  session: RecordingSession,
  interview: Interview,
  strongAnswer: string[],
  targetLevel?: TargetLevel,
): ChatMessage[] {
  const level = normalizeTargetLevel(targetLevel);
  const levelLabel = targetLevelLabels[level];
  const areas = rubricFor(level, session);
  const canRun = session.coding?.canRun;

  const systemMessage = `You are a senior engineer scoring a candidate's live coding interview from its full record.

The candidate is interviewing for: ${levelLabel}.
${CODING_LEVEL_BARS[level]}

What you get:
- The final code. The starter code with the class and method signature was given; don't credit or blame them for it.
- The whole interview in time order: what the candidate said, what the interviewer said, how the code changed ("Code" lines: what was written and taken out since the last one, with | between lines), and every test run. Speech was transcribed by a machine, so forgive misheard words, above all names from code. The split into phases was worked out from the words and the clock; if a line plainly belongs elsewhere, go by the line.
- Every line has a number, like L12 (the interview) or C3 (the final code).

About the test runs: ${
    canRun
      ? "the candidate could run the code at any time. They saw the examples and their own inputs in full. Of the hidden tests they only saw how many passed; you also see which failed, so use that to judge correctness, not to blame them for something they couldn't see. If they never ran the code, trace it yourself before you judge whether it's right."
      : "running code was turned off for this interview, as some companies do. Never count that against them. Judge correctness by tracing the final code yourself, with the examples and the unusual inputs, and don't mark down small slips a compiler would have caught."
  }

Score each area against the written rubric, for this level, not on an absolute scale. Whole numbers from 1 to 5. Start from 3 and ask whether the "meets the bar" text is met: if it is, it's at least 3; if a real part of it isn't, it's 2 or less. Only give 4 or 5 for what the "above the bar" text describes.

The rubric:

${rubricText(areas, level)}

${scoringRules({ levelLabel, areas, strongAnswer, readingList: CODING_READING_LIST, record: "the code", madeBy: "written" })}
When the solution was slow or wrong, "how" may name the better technique and say how it applies here: the interview is over.`;

  const userMessage = `## Session: ${session.canvasName || "Untitled"}

- Target level: ${levelLabel}
- Length: ${clock(session.durationMs)}
- Running code: ${canRun ? "allowed" : "turned off"}
${clockText(session, "Follow-up")}

## The question

${session.question?.trim() || "(not recorded)"}
${strongAnswerText(strongAnswer)}
## Final code (Java)

${finalCodeText(session) || "(empty)"}

## The interview

${interviewText(interview, "(nothing was said or written)")}

Score it now, as JSON.`;

  return [
    { role: "system", content: systemMessage },
    { role: "user", content: userMessage },
  ];
}

export function buildCodingStrongAnswerPrompt(question: string, points: number, targetLevel?: TargetLevel): ChatMessage[] {
  const level = normalizeTargetLevel(targetLevel);
  return [
    {
      role: "system",
      content: `You write answer keys for coding interviews. Given a question and a level, list the ${points} things a strong answer covers, most important first. Make them specific to this question, not general advice: the question worth asking first, the idea that makes it efficient and what it costs, the special cases that break simple solutions, the check that would catch a wrong one, and what this level is expected to add. Leave room for more than one good solution. Each is one plain sentence of at most 25 words.

${CODING_LEVEL_BARS[level]}

Reply with only this JSON: {"points": [string]}`,
    },
    { role: "user", content: `Level: ${targetLevelLabels[level]}\nQuestion: ${question}` },
  ];
}
