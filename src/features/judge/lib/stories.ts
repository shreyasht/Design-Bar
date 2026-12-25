// The stories told in a leadership round, as the judge took them down. What goes into the story bank
// is the candidate's own words: each part is a quote that code found in the recording, and a
// part that can't be found is left out rather than filled in.

import { isThemeId, type StoryPart, type ToldStory } from "../../../entities/leadership";
import type { EvidenceChecker } from "./evidence";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function partOf(raw: unknown, checker: EvidenceChecker): StoryPart | undefined {
  const { quote, line } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const found = text(quote) ? checker.find(text(quote), text(line)) : undefined;
  if (found?.line.source !== "candidate") return undefined;
  return { quote: found.excerpt, ...(found.line.atMs !== undefined && { atMs: found.line.atMs }) };
}

/** Reads the stories from one judging run. One with nothing in the candidate's words is left out. */
export function readStories(raw: unknown, checker: EvidenceChecker): ToldStory[] {
  return (Array.isArray(raw) ? raw : []).flatMap((item): ToldStory[] => {
    const story = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const title = text(story.title);
    const themes = (Array.isArray(story.themes) ? story.themes : []).filter(isThemeId);
    const strength = Math.round(Number(story.strength));
    const [situation, did, result] = [story.situation, story.did, story.result].map((part) => partOf(part, checker));
    if (!title || !themes.length || !(strength >= 1 && strength <= 5) || !(situation || did || result)) return [];
    const fix = text(story.fix);
    return [{ title, themes, strength, ...(situation && { situation }), ...(did && { did }), ...(result && { result }), ...(fix && { fix }) }];
  });
}
