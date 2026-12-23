import type { ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import type { RecordingSession } from "../../../entities/recording";
import { normalizeTargetLevel, targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import { LEVEL_BARS, barFor, rubricFor } from "../model/rubric";
import { READING_LIST } from "../model/readingList";
import type { Interview, Line } from "../lib/timeline";

/** The answer key is written before the judge sees the interview, so it can't be bent to fit it. */
const STRONG_ANSWER_POINTS = 8;

function clock(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  return `${String(Math.floor(totalSec / 60)).padStart(2, "0")}:${String(totalSec % 60).padStart(2, "0")}`;
}

function lineText(line: Line, withSpeaker = true): string {
  const time = line.atMs === undefined ? "" : ` ${clock(line.atMs)}`;
  return `[${line.ref}${time}] ${withSpeaker ? `${line.who}: ` : ""}${line.text.replace(/\s+/g, " ")}`;
}

function diagramText({ diagram, strokes }: Interview): string {
  if (diagram.length === 0) return strokes ? `(only ${strokes} freehand marks or loose lines)` : "(nothing drawn)";
  const sections = diagram.map((s) => `${s.title}:\n${s.lines.map((l) => lineText(l, false)).join("\n")}`);
  if (strokes) sections.push(`Also ${strokes} freehand marks or loose lines.`);
  return sections.join("\n\n");
}

function interviewText({ before, phases }: Interview): string {
  const sections = phases.map(
    (p) => `### ${p.title} (${clock(p.startMs)} to ${clock(p.endMs)})\n${p.lines.map((l) => lineText(l)).join("\n")}`,
  );
  if (before.length) sections.unshift(`### Just before the recording started\n${before.map((l) => lineText(l)).join("\n")}`);
  return sections.join("\n\n") || "(nothing was said or drawn)";
}

export function buildJudgePrompt(
  session: RecordingSession,
  interview: Interview,
  strongAnswer: string[],
  targetLevel?: TargetLevel,
): ChatMessage[] {
  const level = normalizeTargetLevel(targetLevel);
  const levelLabel = targetLevelLabels[level];
  const areas = rubricFor(level, session);
  const meta = session.interview;
  const clockLines = meta
    ? [
        `- Planned length: ${meta.baseMinutes} minutes`,
        `- Time extensions used: ${meta.extensions} of 2 (45 minutes each); allowed time ${meta.baseMinutes + meta.extensions * 45} minutes`,
        meta.curveball
          ? `- Curveball at ${clock(meta.curveball.atMs)}: "${meta.curveball.text}"`
          : "- No curveball was given",
      ].join("\n")
    : "- No interview clock data (older recording)";
  const rubric = areas
    .map(
      (a, i) =>
        `${i + 1}. ${a.name}\n   Covers: ${a.covers}\n   Below the bar: ${a.below}\n   3 = meets the bar: ${barFor(a, level)}\n   Above the bar: ${a.above}`,
    )
    .join("\n");

  const systemMessage = `You are a senior system design interviewer scoring a candidate's high-level design interview from its full record.

The candidate is interviewing for: ${levelLabel}.
${LEVEL_BARS[level]}

What you get:
- The final diagram as text: every box, and which arrow goes from where to where. Go by this. A picture of the same canvas may come with the message; use it only for layout and freehand marks. If there's no picture, the text is complete enough to judge from.
- The whole interview in time order: what the candidate said, what the interviewer said, and what was drawn. Speech was transcribed by a machine, so forgive misheard words. The split into phases was worked out from the words and the clock; if a line plainly belongs elsewhere, go by the line.
- Every line has a number, like L12 (the interview) or D3 (the diagram).

Score each area against the written rubric, for this level, not on an absolute scale. Whole numbers from 1 to 5. Start from 3 and ask whether the "meets the bar" text is met: if it is, it's at least 3; if a real part of it isn't, it's 2 or less. Only give 4 or 5 for what the "above the bar" text describes.

The rubric:

${rubric}

Every score needs proof. For each area give two to four observations, each one of these:
- Something that happened: {"note": what it shows and how it affects this score, "line": the line number, "quote": the words copied exactly from that line, 4 to 25 words}. Prefer the candidate's own words or the diagram. Quote the interviewer only to show a hint, a nudge or pushback.
- Something that never happened: {"note": what's absent and why it matters at this level, "missing": 2 to 5 words or short terms that would certainly appear if they had covered it}. Use this only if none of those terms was said or drawn by the candidate. If they touched on it, quote where they did instead.
Every quote and every "missing" list, here and in the feedback below, is checked against the recording by a program. Claims that don't check out are thrown away, and a score with no claim left doesn't count. Never join, tidy or invent quotes.

${
  strongAnswer.length
    ? `You also get a list of what a strong answer to this question usually covers. It's a guide, not a script: a good alternative counts as covered. For each point say "covered", "partly" or "missed", with the line that shows it unless it was missed.
`
    : ""
}
Then give:
- "overallScore": 1 to 5, whole, against the ${levelLabel} bar. Weigh the areas that matter most for this level; don't just average.
- "levelVerdict": one sentence that starts with "Strong hire", "Hire", "Leans hire", "Leans no hire" or "No hire", then "at ${levelLabel}", then the main reason. It must fit the overall score: 1 is "No hire", 2 "Leans no hire", 3 "Leans hire" or "Hire", 4 "Hire" or "Strong hire", 5 "Strong hire".
- "wentWell": two to five things worth repeating next time. "title" is a few words; "note" says what they did and why it works at this level; prove it with "line" and "quote".
- "toImprove": three to seven things that went wrong or were missing, the ones that would raise the score most first. "title" is a few words. "note" says what went wrong here and why it matters at this level; prove it with "line" and "quote", or with "missing". "how" says exactly what to do instead next time, in two or three sentences. "say" is one or two sentences they could have said out loud at that point in this interview. "read" names one or two topics from this list that would help, or none if nothing fits:
${Object.entries(READING_LIST)
  .map(([topic, { about }]) => `  ${topic}: ${about}`)
  .join("\n")}
Write the feedback to the candidate as "you": direct, specific and kind. Don't write web addresses.

Reply with only this JSON:
{
  "dimensions": [{ "name": string, "score": number, "observations": [{ "note": string, "line": string, "quote": string } or { "note": string, "missing": [string] }] }],
  "strongAnswer": [{ "point": number, "status": "covered" | "partly" | "missed", "line": string }],
  "overallScore": number,
  "levelVerdict": string,
  "wentWell": [{ "title": string, "note": string, "line": string, "quote": string }],
  "toImprove": [{ "title": string, "note": string, "line": string, "quote": string or "missing": [string], "how": string, "say": string, "read": [topic] }]
}
Use these area names exactly: ${areas.map((a) => a.name).join("; ")}.`;

  const userMessage = `## Session: ${session.canvasName || "Untitled"}

- Target level: ${levelLabel}
- Question: ${session.question?.trim() || "(not recorded)"}
- Length: ${clock(session.durationMs)}
${clockLines}
${
  strongAnswer.length
    ? `
## What a strong answer usually covers

${strongAnswer.map((p, i) => `${i + 1}. ${p}`).join("\n")}
`
    : ""
}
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
export function buildStrongAnswerPrompt(question: string, targetLevel?: TargetLevel): ChatMessage[] {
  const level = normalizeTargetLevel(targetLevel);
  return [
    {
      role: "system",
      content: `You write answer keys for system design interviews. Given a question and a level, list the ${STRONG_ANSWER_POINTS} things a strong 45-minute answer covers, most important first. Make them specific to this question, not general advice: name the decision, risk or number that matters here, and leave room for more than one good solution. Each is one plain sentence of at most 25 words. Include the hardest part of this problem, and what this level is expected to add.

${LEVEL_BARS[level]}

Reply with only this JSON: {"points": [string]}`,
    },
    { role: "user", content: `Level: ${targetLevelLabels[level]}\nQuestion: ${question}` },
  ];
}
