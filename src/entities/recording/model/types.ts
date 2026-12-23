import type { ChatbotMessage, ExcalidrawElementData, TranscriptionSegment } from "../../../shared/types";

export type { ChatbotMessage, TranscriptionSegment };

export type JudgeDimension = {
  name: string;
  score: number;
  observations: string[];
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
};

export type JudgeStatus =
  | { state: "idle" }
  | { state: "running"; sessionId: string }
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
  | "recording_resumed";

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
};

/** Interview clock and curveball for one session. */
export type InterviewMeta = {
  /** Planned length before extensions, in minutes (default 45). */
  baseMinutes: number;
  /** How many 45-minute extensions were used (at most 2). */
  extensions: number;
  /** Pacing nudges already given, so each is said once. */
  nudges: string[];
  /** The curveball the interviewer introduced, if any. */
  curveball?: { atMs: number; text: string };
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
};

export type RecordingSummary = Pick<
  RecordingSession,
  "sessionId" | "canvasId" | "canvasName" | "startedAt" | "endedAt" | "durationMs" | "eventCount"
> & {
  hasAudio?: boolean;
  hasTranscription?: boolean;
};
