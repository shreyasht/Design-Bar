import type { CodingRecord } from "../../../entities/coding";
import type { RecordingSession } from "../../../entities/recording";
import { normalizeTargetLevel, targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import type { ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import type { Interview } from "../lib/timeline";
import { LOW_LEVEL_BARS } from "../model/lowLevelRubric";
import { LOW_LEVEL_READING_LIST } from "../model/readingList";
import { rubricFor } from "../model/rubric";
import { finalCodeText } from "./buildCodingJudgePrompt";
import { clock, clockText, interviewText, rubricText, scoringRules, strongAnswerText } from "./judgeText";

const changeOf = (coding: CodingRecord | undefined): string => coding?.problem.change?.statement.replace(/`/g, "") ?? "";

const ABOUT_PARTNER = `About the AI partner:
- An AI assistant in the editor, which they were allowed to use. "Candidate to AI partner" lines are what they typed to it, "AI partner" lines what it said back, and "AI partner, in the code" lines what it wrote into their code. In the final code, lines marked "AI partner" still stand as it wrote them. All other code is the candidate's own typing.
- It was told to write only what they guide it to, to ask about anything they leave open before it writes, and to hand every design decision back. So a reply that hands one back means they had asked for it. A question from it means the request left something open: look at how well they settled it.
- Asking about Java, or having it write what they described well, is normal and costs nothing. How much they typed themselves doesn't matter; what they decided does.
- Give credit for an idea only if they had it before the partner did. The partner's words are never proof of what the candidate knows, but you may quote them to show what they accepted, corrected or turned down.
- They answer for all code in the editor, whoever wrote it: a mistake they took over from the partner counts as theirs.

`;

export function buildLowLevelJudgePrompt(
  session: RecordingSession,
  interview: Interview,
  strongAnswer: string[],
  targetLevel?: TargetLevel,
): ChatMessage[] {
  const level = normalizeTargetLevel(targetLevel);
  const levelLabel = targetLevelLabels[level];
  const areas = rubricFor(level, session);
  const canRun = session.coding?.canRun;
  const changeGiven = Boolean(session.interview?.curveball);
  const usedPartner = areas.some((a) => a.name === "Directing the AI Partner");

  const systemMessage = `You are a senior engineer scoring a candidate's live low-level design interview from its full record. They designed a small system in Java and built it. The brief fixed one front class and its methods; every class behind it was their decision.

The candidate is interviewing for: ${levelLabel}.
${LOW_LEVEL_BARS[level]}

What you get:
- The final code, all in one file because the app works that way; don't blame them for that. The front class with empty methods was given; don't credit or blame them for its name and methods.
- The whole interview in time order: what the candidate said, what the interviewer said, how the code changed ("Code" lines: what was written and taken out since the last one, with | between lines), and every run. Speech was transcribed by a machine, so forgive misheard words, above all names from code. The split into phases was worked out from the words and the clock; if a line plainly belongs elsewhere, go by the line.
- Every line has a number, like L12 (the interview) or C3 (the final code).

About the design:
- The tests can't see it. One class that does everything passes them as well as a clean design, so passing tests say nothing about the classes. Read the code for that.
- There's no single right set of classes. Judge what each one is in charge of and what a change would cost, not whether it matches the design you'd make. Few classes with clear jobs beat many thin ones.
- A pattern counts only for what it does in this system. Don't ask for one, and don't reward the name.
${
  changeGiven
    ? "- Partway through they were given a change to the requirements. Runs marked \"Tests for the change\" are from after it, and are expected to fail at first. Judge Working Code by the runs before the change, and Taking the Change by what they had to touch."
    : "- The interview ended before a change to the requirements was given. Don't count that against them, and don't guess how one would have gone."
}

${usedPartner ? ABOUT_PARTNER : ""}About the runs: ${
    canRun
      ? "the candidate could run the code at any time, with the tests or with a main method of their own. They saw the examples in full. Of the hidden tests they only saw how many passed; you also see which failed, so use that to judge what works, not to blame them for something they couldn't see. Tests make one call at a time, so they say nothing about two people at once. If they never ran the code, trace it yourself."
      : "running code was turned off for this interview, as some companies do. Never count that against them. Judge what works by tracing the final code yourself, and don't mark down small slips a compiler would have caught."
  }

Score each area against the written rubric, for this level, not on an absolute scale. Whole numbers from 1 to 5. Start from 3 and ask whether the "meets the bar" text is met: if it is, it's at least 3; if a real part of it isn't, it's 2 or less. Only give 4 or 5 for what the "above the bar" text describes. Count each gap once, in the area it fits best. For the overall score, "Classes & Responsibilities", "Boundaries" and "Taking the Change" matter most, then "Working Code".${usedPartner ? ' Someone who kept asking the partner for the design has not shown that they can make one, so take that into account in those areas too.' : ""}

The rubric:

${rubricText(areas, level)}

${scoringRules({ levelLabel, areas, strongAnswer, readingList: LOW_LEVEL_READING_LIST, record: "the code", madeBy: "written" })}
When the design was weak, "how" may name the class or the split you'd make and say what it buys them here: the interview is over.`;

  const userMessage = `## Session: ${session.canvasName || "Untitled"}

- Target level: ${levelLabel}
- Length: ${clock(session.durationMs)}
- Running code: ${canRun ? "allowed" : "turned off"}
- AI partner: ${usedPartner ? "used" : session.coding?.partner ? "there, but not used; that counts neither for nor against them" : "not part of this interview; don't mention it"}
${clockText(session, "Change")}

## The brief

${session.question?.trim() || "(not recorded)"}
${changeGiven && changeOf(session.coding) ? `\n## The change, as shown on their screen when it was given\n\n${changeOf(session.coding)}\n` : ""}${strongAnswerText(strongAnswer)}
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

export function buildLowLevelStrongAnswerPrompt(brief: string, points: number, coding: CodingRecord, targetLevel?: TargetLevel): ChatMessage[] {
  const level = normalizeTargetLevel(targetLevel);
  const notes = coding.problem.judgeNotes ?? [];
  return [
    {
      role: "system",
      content: `You write answer keys for low-level design interviews, where the candidate designs the classes behind one front class and builds them in 45 minutes. Given a brief, the change that comes partway through and a level, list the ${points} things a strong answer covers, most important first. Make them specific to this system, not general advice: which rules need a home of their own and why, who owns which state, what the change should touch and what it shouldn't, the special case that breaks simple versions, the step that goes wrong when two people act at once, and what this level is expected to add. Describe what has to be kept apart, not class names, and leave room for more than one good design. Don't ask for patterns by name. Each is one plain sentence of at most 25 words.

${LOW_LEVEL_BARS[level]}

Reply with only this JSON: {"points": [string]}`,
    },
    {
      role: "user",
      content: `Level: ${targetLevelLabels[level]}\n\nThe brief:\n${brief}\n\nThe change:\n${changeOf(coding)}${notes.length ? `\n\nNotes from the author of the problem:\n${notes.map((n) => `- ${n}`).join("\n")}` : ""}`,
    },
  ];
}
