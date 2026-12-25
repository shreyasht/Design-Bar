import { STRONG_STORY, THEMES, leadershipLevel, themeOf, type LeadershipQuestion } from "../../../entities/leadership";
import type { RecordingSession } from "../../../entities/recording";
import { targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import type { ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import type { Interview } from "../lib/timeline";
import { LEADERSHIP_BARS } from "../model/leadershipRubric";
import { LEADERSHIP_READING_LIST } from "../model/readingList";
import { rubricFor } from "../model/rubric";
import { clock, interviewText, rubricText, scoringRules, strongAnswerText } from "./judgeText";

/**
 * What a strong round has: what every story needs, then what each theme needs. It's written down
 * here rather than asked of the AI, so you can read it before the round and it's the same each time.
 */
export function strongRoundPoints(questions: LeadershipQuestion[]): string[] {
  // With several themes, the first point of each keeps the list short enough to read.
  const ofTheme = ({ theme }: LeadershipQuestion) =>
    questions.length === 1 ? themeOf(theme).strong : [`${themeOf(theme).title}: ${themeOf(theme).strong[0]}`];
  return [...STRONG_STORY, ...questions.flatMap(ofTheme)];
}

export function buildLeadershipJudgePrompt(
  session: RecordingSession,
  interview: Interview,
  strongAnswer: string[],
  targetLevel: TargetLevel,
): ChatMessage[] {
  const level = leadershipLevel(targetLevel);
  const levelLabel = targetLevelLabels[level];
  const areas = rubricFor(level, session);
  const questions = session.interview?.leadership ?? [];
  const meta = session.interview;

  const systemMessage = `You lead engineers yourself, and you're scoring a candidate's leadership round from its full record. They told the interviewer about things that happened to them at work, and the interviewer dug into each one.

The candidate is interviewing for: ${levelLabel}.
${LEADERSHIP_BARS[level]}

What you get:
- The whole conversation in time order. Speech was transcribed by a machine, so forgive misheard words, filler words and unfinished sentences. Every line has a number, like L12.

What to go by:
- Score only what was said. You can't know what they did but didn't tell, so never guess at it, and never fill a gap in a story with something likely.
- Judge the way they led, not whether you'd have done the same. More than one way can be right, and habits differ between countries and companies. A story that ended badly, told honestly, can score as high as any.
- Whether something is true can't be checked. Go by whether the details fit together and hold up when the interviewer digs in.
- What comes out only after a follow-up still counts, but a little less than what they offered themselves. Under "Your Part", hold it against them if they had to be asked more than once.
- They were told they could leave out names. Never hold a missing name of a person or a company against them.
- Personal things about them (accent, health, family, age, beliefs) play no part in any score.
- Not every question has to be reached. If the round stopped early, judge the stories that were told, and leave the points of a question that never came up out of "strongAnswer".

Score each area against the written rubric, for this level, not on an absolute scale. Whole numbers from 1 to 5. Start from 3 and ask whether the "meets the bar" text is met: if it is, it's at least 3; if a real part of it isn't, it's 2 or less. Only give 4 or 5 for what the "above the bar" text describes. Go by the stories together, not only the best one. Count each gap once, in the area it fits best. For the overall score, "Your Part", "Judgment", "Care and Directness" and "Holding Up" matter most.

The rubric:

${rubricText(areas, level)}

${scoringRules({ levelLabel, areas, strongAnswer, readingList: LEADERSHIP_READING_LIST, record: "what they typed", madeBy: "typed" })}

Three more things for this round:
- What's absent is often an ending, a number or their own part, which no list of missing terms can show. Then quote the line where it should have come instead, such as "it went really well in the end".
- The candidate may never have been in a round like this. In "how", say in plain words what a strong answer has there and why interviewers listen for it. Don't use the names of methods without saying what they mean.
- Never make anything up for them. "short", "how" and "say" may use only facts they gave. Where a fact is needed that they didn't give, leave a blank for them to fill in square brackets, like "It took us [how long], and [what changed]". Never suggest that they change what happened.

Add one more key to that JSON, "stories": the stories they told, in order, each one:
{ "title": string, "themes": [string], "strength": number, "situation": { "line": string, "quote": string }, "did": { "line": string, "quote": string }, "result": { "line": string, "quote": string }, "fix": string }
- "title": three to seven words that they'd know this story by. No names of people or companies.
- "themes": which of these it would answer, the best fit first, at most three: ${[...new Set([...questions.map((q) => q.theme), ...THEMES.map((t) => t.id)])].join(", ")}.
- "strength": 1 to 5, whole: how well this one story would hold up at ${levelLabel} as they told it. 3 means it would do.
- "situation", "did" and "result": where they said what was going on, what they did themselves, and how it ended. Copy 6 to 60 words exactly from one line that they said, with ... where you skip something. These are checked against the recording too. If they never said it, leave that part out: don't write it for them.
- "fix": one or two sentences on the one thing that would make this story stronger next time, under the same rule: never make anything up for them.
Leave out anything that wasn't a story. If there were none, give an empty list.`;

  const userMessage = `## Leadership round

- Target level: ${levelLabel}
- Length: ${clock(session.durationMs)}
${
  meta
    ? `- Planned length: ${meta.baseMinutes} minutes\n- Time extensions used: ${meta.extensions} of 2 (45 minutes each)`
    : "- No interview clock data"
}

## The questions planned for this round

${questions.map((q, i) => `${i + 1}. ${themeOf(q.theme).title}: ${q.question}`).join("\n")}
${strongAnswerText(strongAnswer)}
## The conversation

${interviewText(interview, "(nothing was said)")}

Score it now, as JSON.`;

  return [
    { role: "system", content: systemMessage },
    { role: "user", content: userMessage },
  ];
}
