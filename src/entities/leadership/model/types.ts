import type { ThemeId } from "./themes";

/** One question of a round, picked when the round is made so it stays the same all the way through. */
export type LeadershipQuestion = { theme: ThemeId; question: string };

/** What you jot down for one story during a round. Only you see it. */
export type StoryNote = { situation: string; did: string; result: string };

/** The leadership part of a saved session file (see ExcalidrawFile). */
export type LeadershipFile = { questions: LeadershipQuestion[]; notes: StoryNote[] };

/** One part of a story in the candidate's own words, found in the recording. */
export type StoryPart = { quote: string; atMs?: number };

/** A story told in a round, as the judge took it down. A part that never came up is missing. */
export type ToldStory = {
  title: string;
  themes: ThemeId[];
  /** 1 to 5, where 3 would hold up in a real interview. */
  strength: number;
  situation?: StoryPart;
  did?: StoryPart;
  result?: StoryPart;
  /** The one thing to do to it before telling it again. */
  fix?: string;
};
