import { THEMES, THEME_GROUPS, roleAt, themeOf, type LeadershipQuestion, type ThemeId } from "../../../entities/leadership";
import type { PersonalityPick } from "../../../entities/personality";
import type { TargetLevel } from "../../../entities/settings/model/types";
import { saveChatDraft } from "../../../shared/lib/storage/sessionDrafts";

/** How long a round on one theme is; a round over several takes the length from Settings. */
export const THEME_ROUND_MINUTES = 20;

export const roundMinutes = (questions: LeadershipQuestion[], usual: number) =>
  questions.length === 1 ? Math.min(THEME_ROUND_MINUTES, usual) : usual;

const pick = <T>(from: T[]): T => from[Math.floor(Math.random() * from.length)];

function ask(theme: ThemeId, level: TargetLevel, asked: string[]): LeadershipQuestion {
  const all = themeOf(theme).questions[roleAt(level)];
  const fresh = all.filter((q) => !asked.includes(q));
  return { theme, question: pick(fresh.length ? fresh : all) };
}

/** The questions for one round: on this theme, or a surprise over four of them with something from each group. */
export function planRound(theme: ThemeId | undefined, level: TargetLevel, asked: string[] = []): LeadershipQuestion[] {
  if (theme) return [ask(theme, level, asked)];
  const themes = THEME_GROUPS.map((group) => pick(THEMES.filter((t) => t.group === group)));
  themes.push(pick(THEMES.filter((t) => !themes.includes(t))));
  // In any order, so you can't tell what's next.
  return themes
    .map((t) => ({ t, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ t }) => ask(t.id, level, asked));
}

// So that a second round on a theme doesn't open with the question you've just had.
const ASKED_KEY = "solve-out-loud.leadership.asked";
function askedBefore(): string[] {
  try {
    return JSON.parse(localStorage.getItem(ASKED_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/** Creates a round and makes it the active session. */
export async function createLeadershipRound(theme: ThemeId | undefined, level: TargetLevel, personality?: PersonalityPick): Promise<void> {
  const questions = planRound(theme, level, askedBefore());
  localStorage.setItem(ASKED_KEY, JSON.stringify([...askedBefore(), ...questions.map((q) => q.question)].slice(-60)));
  const title = theme ? themeOf(theme).title : "Surprise round";
  const created = await window.canvasAPI.create(title, "leadership", level, personality);
  await window.canvasAPI.save(created.id, { type: "excalidraw", version: 2, elements: [], files: {}, leadership: { questions, notes: [] } });
  const question = questions.map((q) => (theme ? q.question : `${themeOf(q.theme).title}: ${q.question}`)).join("\n");
  await saveChatDraft({ canvasId: created.id, interviewQuestion: title, interviewQuestionFull: question, messages: [] });
}
