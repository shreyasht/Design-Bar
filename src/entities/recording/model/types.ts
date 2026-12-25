import type { ChatbotMessage, ExcalidrawElementData, TranscriptionSegment } from "../../../shared/types";

import type { CodeRun, CodingRecord } from "../../coding";
import type { LeadershipQuestion, ToldStory } from "../../leadership";
import type { Personality } from "../../personality";
import type { TargetLevel } from "../../settings/model/types";

export type { ChatbotMessage, TranscriptionSegment };

/** One claim behind a score. Every quote here was found in the recording by code, not taken on trust. */
export type JudgeObservation = {
  note: string;
  quote?: string;
  source?: "candidate" | "interviewer" | "canvas" | "code" | "tests" | "partner";
  /** When it was said or drawn, on the interview clock. */
  atMs?: number;
};

export type JudgeDimension = {
  name: string;
  score: number;
  /** Plain strings in reports from before quotes were checked. */
  observations: (string | JudgeObservation)[];
  /** The score each judging run gave; `score` is the middle one. */
  runScores?: number[];
  /** None of the claims behind this score could be found in the recording. */
  unproven?: boolean;
};

/** One thing a strong answer to this question covers, and whether this interview did. */
export type StrongAnswerPoint = { point: string; status: "covered" | "partly" | "missed"; atMs?: number };

export type ReadingLink = { title: string; source: string; url: string };

/** Something that went well, with the moment that shows it. `short` is why it worked, in a few words. */
export type WentWell = JudgeObservation & { title: string; short?: string };

/** Something that went wrong (`note`), what to do instead, and where to read more. */
export type ToImprove = JudgeObservation & {
  title: string;
  /** `how` in a few words, for the scorecard's one line. Older reports have none. */
  short?: string;
  how: string;
  /** A line the candidate could have said in this interview. */
  say?: string;
  read: ReadingLink[];
};

export type JudgeReport = {
  sessionId: string;
  model: string;
  judgedAt: string;
  dimensions: JudgeDimension[];
  overallScore: number;
  strengths: string[];
  improvements: string[];
  /** The level this report was graded against, e.g. "Engineering Manager". Older reports have none. */
  targetLevel?: string;
  /** One-line verdict against that level's bar, e.g. "Leans hire at Engineering Manager". */
  levelVerdict?: string;
  /** Interview clock: planned minutes and 45-minute extensions used. */
  plannedMinutes?: number;
  timeExtensions?: number;
  /** Who interviewed you. The judge never hears it. */
  personality?: Personality;
  /** The overall score from each judging run; `overallScore` is the middle one. */
  runScores?: number[];
  /** Claims left out because their quote wasn't in the recording. */
  removedClaims?: number;
  strongAnswer?: StrongAnswerPoint[];
  /** Detailed feedback, in order of importance; the first three of `toImprove` are the top fixes. */
  wentWell?: WentWell[];
  toImprove?: ToImprove[];
  /** Only leadership rounds: the stories you told, in your own words. */
  stories?: ToldStory[];
};

export type JudgeStatus =
  | { state: "idle" }
  | { state: "running"; sessionId: string; step?: string }
  | { state: "done"; sessionId: string; report: JudgeReport }
  | { state: "error"; sessionId: string; error: string };

export type RecordedAction =
  | "element_created"
  | "element_deleted"
  | "element_moved"
  | "element_resized"
  | "element_rotated"
  | "element_restyled"
  | "element_reshaped"
  | "text_edited"
  | "scene_cleared"
  | "speech"
  | "question_generated"
  | "candidate_question"
  | "interviewer_response"
  | "interviewer_pacing"
  | "interviewer_curveball"
  | "interviewer_nudge"
  | "recording_left"
  | "recording_resumed"
  | "code_changed"
  | "code_run"
  | "partner_asked"
  | "partner_replied";

export type EventChanges = Record<string, { from: unknown; to: unknown }>;

export type InteractionEvent = {
  seq: number;
  timestamp?: string;
  elapsedMs?: number;
  action: RecordedAction;
  summary: string;
  elementId?: string;
  elementType?: string;
  snapshot?: Record<string, unknown>;
  /** The whole code at this moment (code_changed). */
  code?: string;
  /** Set when the AI partner wrote this change, not the candidate (code_changed). */
  by?: "partner";
  /** What a run gave back (code_run). */
  run?: CodeRun;
};

/** Interview clock and curveball for one session. */
export type InterviewMeta = {
  /** Planned length before extensions, in minutes (default 45). */
  baseMinutes: number;
  /** The level picked when the interview was started, which the judge goes by. */
  level?: TargetLevel;
  /** Who interviewed you. Interviews from before there was a choice have none. */
  personality?: Personality;
  /** How many 45-minute extensions were used (at most 2). */
  extensions: number;
  /** Pacing nudges already given, so each is said once. */
  nudges: string[];
  /** The curveball the interviewer introduced, if any. */
  curveball?: { atMs: number; text: string };
  /** Only leadership rounds have this: the questions planned for it. */
  leadership?: LeadershipQuestion[];
  /** The recording was saved from an unfinished draft rather than stopped normally. */
  savedAfterInterruption?: boolean;
};

export const EXTENSION_MINUTES = 45;
export const MAX_EXTENSIONS = 2;

export function interviewLimitMs(meta: InterviewMeta): number {
  return (meta.baseMinutes + meta.extensions * EXTENSION_MINUTES) * 60_000;
}

export type RecordingSession = {
  schemaVersion: string;
  app: "system-design-ai";
  sessionId: string;
  canvasId: string;
  canvasName: string;
  name?: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  eventCount: number;
  events: InteractionEvent[];
  finalScene: {
    elements: ExcalidrawElementData[];
    appState?: {
      viewBackgroundColor: string;
      theme?: string;
    };
  };
  question?: string;
  narrative?: string;
  hasAudio?: boolean;
  audioMimeType?: string;
  transcription?: TranscriptionSegment[];
  chatHistory?: ChatbotMessage[];
  interview?: InterviewMeta;
  /** Only coding interviews have this. */
  coding?: CodingRecord;
};

export type RecordingSummary = Pick<
  RecordingSession,
  "sessionId" | "canvasId" | "canvasName" | "startedAt" | "endedAt" | "durationMs" | "eventCount"
> & {
  hasAudio?: boolean;
  hasTranscription?: boolean;
};
