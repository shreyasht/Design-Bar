// The parts of the judge's instructions that system design and coding interviews share.

import type { RecordingSession } from "../../../entities/recording";
import type { TargetLevel } from "../../../entities/settings/model/types";
import type { ReadingLink } from "../../../entities/recording";
import { barFor, type RubricArea } from "../model/rubric";
import type { Interview, Line } from "../lib/timeline";

export function clock(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  return `${String(Math.floor(totalSec / 60)).padStart(2, "0")}:${String(totalSec % 60).padStart(2, "0")}`;
}

export function lineText(line: Line, withSpeaker = true): string {
  const time = line.atMs === undefined ? "" : ` ${clock(line.atMs)}`;
  return `[${line.ref}${time}] ${withSpeaker ? `${line.who}: ` : ""}${line.text.replace(/\s+/g, " ")}`;
}

export function interviewText({ before, phases }: Interview, nothing = "(nothing was said or drawn)"): string {
  const sections = phases.map(
    (p) => `### ${p.title} (${clock(p.startMs)} to ${clock(p.endMs)})\n${p.lines.map((l) => lineText(l)).join("\n")}`,
  );
  if (before.length) sections.unshift(`### Just before the recording started\n${before.map((l) => lineText(l)).join("\n")}`);
  return sections.join("\n\n") || nothing;
}

export function clockText({ interview: meta }: RecordingSession, change: "Curveball" | "Follow-up" | "Change"): string {
  if (!meta) return "- No interview clock data (older recording)";
  return [
    `- Planned length: ${meta.baseMinutes} minutes`,
    `- Time extensions used: ${meta.extensions} of 2 (45 minutes each); allowed time ${meta.baseMinutes + meta.extensions * 45} minutes`,
    meta.curveball ? `- ${change} at ${clock(meta.curveball.atMs)}: "${meta.curveball.text}"` : `- No ${change.toLowerCase()} was given`,
  ].join("\n");
}

export function rubricText(areas: RubricArea[], level: TargetLevel): string {
  return areas
    .map(
      (a, i) =>
        `${i + 1}. ${a.name}\n   Covers: ${a.covers}\n   Below the bar: ${a.below}\n   3 = meets the bar: ${barFor(a, level)}\n   Above the bar: ${a.above}`,
    )
    .join("\n");
}

export function strongAnswerText(points: string[]): string {
  if (points.length === 0) return "";
  return `
## What a strong answer usually covers

${points.map((p, i) => `${i + 1}. ${p}`).join("\n")}
`;
}

type ScoringRules = {
  levelLabel: string;
  areas: RubricArea[];
  strongAnswer: string[];
  readingList: Record<string, { about: string; links: ReadingLink[] }>;
  /** What the candidate made: "the diagram" or "the code". */
  record: string;
  /** How it came about: "drawn" or "written". */
  madeBy: string;
};

/** How to prove a score, what else to give, and the shape of the reply. */
export function scoringRules({ levelLabel, areas, strongAnswer, readingList, record, madeBy }: ScoringRules): string {
  return `Every score needs proof. For each area give two to four observations, each one of these:
- Something that happened: {"note": what it shows and how it affects this score, "line": the line number, "quote": the words copied exactly from that line, 4 to 25 words}. Prefer the candidate's own words or ${record}. Quote the interviewer only to show a hint, a nudge or pushback.
- Something that never happened: {"note": what's absent and why it matters at this level, "missing": 2 to 5 words or short terms that would certainly appear if they had covered it}. Use this only if none of those terms was said or ${madeBy} by the candidate. If they touched on it, quote where they did instead.
Every quote and every "missing" list, here and in the feedback below, is checked against the recording by a program. Claims that don't check out are thrown away, and a score with no claim left doesn't count. Never join, tidy or invent quotes.
Interviewers have different manners. Some are friendly, others are curt, doubtful or short of time. Score only what the candidate did: a friendly, doubtful or flat reply says nothing about whether an answer was good, and an answer the interviewer cut short isn't rambling for that reason alone.

${
  strongAnswer.length
    ? `You also get a list of what a strong answer to this question usually covers. It's a guide, not a script: a good alternative counts as covered. For each point say "covered", "partly" or "missed", with the line that shows it unless it was missed.
`
    : ""
}
Then give:
- "overallScore": 1 to 5, whole, against the ${levelLabel} bar. Weigh the areas that matter most for this level; don't just average.
- "levelVerdict": one sentence that starts with "Strong hire", "Hire", "Leans hire", "Leans no hire" or "No hire", then "at ${levelLabel}", then a colon and the main reason, in at most 25 words. It must fit the overall score: 1 is "No hire", 2 "Leans no hire", 3 "Leans hire" or "Hire", 4 "Hire" or "Strong hire", 5 "Strong hire".
The scorecard shows only the "title" and "short" of each point until it's opened, so the two together must make sense on one line.
- "wentWell": two to five things worth repeating next time. "title" is what they did, in at most six words; "short" is why it worked, in at most ten words; "note" says what they did and why it works at this level; prove it with "line" and "quote".
- "toImprove": three to seven things that went wrong or were missing, the ones that would raise the score most first. "title" is what went wrong, in at most six words. "short" is what to do instead, in at most ten words. "note" says what went wrong here and why it matters at this level; prove it with "line" and "quote", or with "missing". "how" says exactly what to do instead next time, in two or three sentences. "say" is one or two sentences they could have said out loud at that point in this interview. "read" names one or two topics from this list that would help, or none if nothing fits:
${Object.entries(readingList)
  .map(([topic, { about }]) => `  ${topic}: ${about}`)
  .join("\n")}
Write the feedback to the candidate as "you": direct, specific and kind. Don't write web addresses.

Reply with only this JSON:
{
  "dimensions": [{ "name": string, "score": number, "observations": [{ "note": string, "line": string, "quote": string } or { "note": string, "missing": [string] }] }],
  "strongAnswer": [{ "point": number, "status": "covered" | "partly" | "missed", "line": string }],
  "overallScore": number,
  "levelVerdict": string,
  "wentWell": [{ "title": string, "short": string, "note": string, "line": string, "quote": string }],
  "toImprove": [{ "title": string, "short": string, "note": string, "line": string, "quote": string or "missing": [string], "how": string, "say": string, "read": [topic] }]
}
Use these area names exactly: ${areas.map((a) => a.name).join("; ")}.`;
}
