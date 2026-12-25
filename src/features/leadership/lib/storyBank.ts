// The story bank: your stories by theme, from rounds the judge scored and ones you wrote down.
// Kept in this browser and, like everything else, mirrored to the backup folder. Nothing here is ever sent anywhere.

import type { StoryNote, ThemeId, ToldStory } from "../../../entities/leadership";
import { LOCAL_AI } from "../../../shared/lib/ai/localMode";
import { backupJson, backupPaths, readBackupFile } from "../../../shared/lib/storage/diskBackup";

export type BankStory = StoryNote & {
  id: string;
  title: string;
  themes: ThemeId[];
  /** How well it held up when you told it, 1 to 5. Missing until you've told it in a round. */
  strength?: number;
  fix?: string;
  /** The recording it was told in. */
  sessionId?: string;
  /** You changed it by hand, so judging that recording again leaves it alone. */
  edited?: boolean;
  /** When it was told or written down. */
  date: string;
};

const KEY = "solve-out-loud.stories";

function read(): BankStory[] | undefined {
  try {
    const saved = localStorage.getItem(KEY);
    return saved ? (JSON.parse(saved) as BankStory[]) : undefined;
  } catch {
    return undefined;
  }
}

/** Your stories. In a fresh browser they come back from the backup folder first, so nothing there is overwritten. */
export async function loadStories(): Promise<BankStory[]> {
  const here = read();
  if (here || !LOCAL_AI) return here ?? [];
  const file = await readBackupFile(backupPaths.stories()).catch(() => null);
  if (!file) return [];
  try {
    const stories = JSON.parse(new TextDecoder().decode(file)) as BankStory[];
    if (!Array.isArray(stories)) return [];
    localStorage.setItem(KEY, JSON.stringify(stories));
    return stories;
  } catch {
    return [];
  }
}

async function change(update: (stories: BankStory[]) => BankStory[]): Promise<BankStory[]> {
  const next = update(await loadStories());
  localStorage.setItem(KEY, JSON.stringify(next));
  backupJson(backupPaths.stories(), next);
  return next;
}

export const saveStory = (story: BankStory) =>
  change((all) => (all.some((s) => s.id === story.id) ? all.map((s) => (s.id === story.id ? story : s)) : [...all, story]));

export const deleteStory = (id: string) => change((all) => all.filter((s) => s.id !== id));

/** Adds what you told in a round. Judging the same round again replaces its stories, but not ones you've edited. */
export function keepToldStories(told: ToldStory[], sessionId: string, date: string): Promise<BankStory[]> {
  return change((all) => {
    const kept = all.filter((s) => s.sessionId !== sessionId || s.edited);
    const known = new Set(kept.filter((s) => s.sessionId === sessionId).map((s) => s.id));
    const added = told.map(({ title, themes, strength, situation, did, result, fix }, i): BankStory => ({
      id: `${sessionId}-${i + 1}`,
      title,
      themes,
      strength,
      situation: situation?.quote ?? "",
      did: did?.quote ?? "",
      result: result?.quote ?? "",
      fix,
      sessionId,
      date,
    }));
    return [...kept, ...added.filter((s) => !known.has(s.id))];
  });
}

/** It would do in a real interview: 3 or more, and it says what you did and how it ended. */
const holdsUp = (s: BankStory) => (s.strength ?? 0) >= 3 && Boolean(s.did.trim() && s.result.trim());

/** Best first. One you haven't told yet comes last. */
export const storiesFor = (stories: BankStory[], theme: ThemeId) =>
  stories
    .filter((s) => s.themes.includes(theme))
    .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0) || b.date.localeCompare(a.date));

export type Readiness = "ready" | "weak" | "untold" | "none";

export function readiness(stories: BankStory[], theme: ThemeId): Readiness {
  const all = storiesFor(stories, theme);
  if (all.some(holdsUp)) return "ready";
  if (all.some((s) => s.strength !== undefined)) return "weak";
  return all.length ? "untold" : "none";
}
