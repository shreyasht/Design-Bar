export type TargetLevel = "senior" | "staff" | "senior-staff" | "em" | "senior-em" | "director";

export const targetLevelLabels: Record<TargetLevel, string> = {
  senior: "Senior Engineer",
  staff: "Lead / Staff Engineer",
  "senior-staff": "Senior Staff Engineer",
  em: "Engineering Manager",
  "senior-em": "Senior Engineering Manager",
  director: "Director of Engineering",
};

export const isManagerLevel = (level: TargetLevel) => level === "em" || level === "senior-em" || level === "director";

export function normalizeTargetLevel(level: unknown): TargetLevel {
  // What Senior Staff was called before there was a Director.
  if (level === "principal") return "senior-staff";
  return typeof level === "string" && level in targetLevelLabels ? (level as TargetLevel) : "em";
}

export type Settings = {
  openRouterApiKey: string;
  geminiApiKey: string;
  audioModel: string;
  smartModel: string;
  fastModel: string;
  enableAudioRecording: boolean;
  enableAudioTranscription: boolean;
  enableJudge: boolean;
  enableQuestionGen: boolean;
  enableChatbot: boolean;
  /** Read the interviewer's chat replies aloud with the browser's built-in voice. */
  speakReplies: boolean;
  /** Name of the browser voice to use; empty = the browser's default voice. */
  replyVoice: string;
  /** The role level the judge grades against and the interviewer pitches to. */
  targetLevel: TargetLevel;
  /** Planned interview length in minutes before any extensions. */
  interviewMinutes: number;
  /** Interviewer throws one realistic curveball partway through. */
  enableCurveballs: boolean;
  /** Interviewer watches the canvas (or the code) and asks when it goes off track or changes direction. */
  enableCanvasNudges: boolean;
  /** Coding interviews: your code may be run against tests on this computer. */
  enableCodeRunning: boolean;
  /** Low-level design interviews: an AI partner writes the code you ask for. */
  enableAiPartner: boolean;
  /** Conversation mode: how long (ms) you have to be quiet before Hobbs may start talking. He prepares his reply meanwhile. */
  conversationSilenceMs: number;
  /** Conversation mode: seconds of silence after Hobbs asks something before he asks again once (0 = never). */
  conversationReaskSeconds: number;
  /** Conversation mode: after "let me think", seconds before Hobbs checks in once (0 = never). */
  conversationThinkingSeconds: number;
  /** Conversation mode: Hobbs stops when you talk over him. */
  conversationBargeIn: boolean;
  /** Set once settings saved while that was off by default have been switched on. */
  bargeInOffered?: boolean;
  /** Voice engine for spoken replies: Kokoro (natural, local mode) or the browser's voice. */
  ttsEngine: "kokoro" | "browser";
  /** Kokoro voice name, e.g. "af_heart". */
  kokoroVoice: string;
  /** Local mode: mirror everything to plain files on disk. */
  backupEnabled: boolean;
  /** Backup folder; empty = ~/SolveOutLoud. */
  backupDir: string;
  /** Local mode: after each session, score it and save the scorecard to a git repo, then push. */
  feedbackEnabled: boolean;
  /** Local clone of the repo that gets the scorecards. */
  feedbackRepoPath: string;
  /** Folder inside that repo. */
  feedbackFolder: string;
  /** The interviewer's name, used in the chat, the voice pill and how it introduces itself. */
  interviewerName: string;
  /** Set once settings saved under the interviewer's old name have been moved to the new one. */
  interviewerRenamed?: boolean;
  /** Local mode: model for the interviewer and question writing; empty = the AI tool's default (Sonnet for Claude Code, Sol for Codex). */
  localInterviewerModel: string;
  /** Local mode: model for the judge; empty = the AI tool's default (Opus for Claude Code, Astra for Codex). */
  localJudgeModel: string;
  /** The settings you've picked in the app. The rest follow your config file, or the defaults. Missing if they were saved before this was kept. */
  chosen?: (keyof Settings)[];
};

export const defaultSettings: Settings = {
  openRouterApiKey: "",
  geminiApiKey: "",
  audioModel: "gemini-3.5-transcribe-live",
  smartModel: "nvidia/nemotron-3-ultra-550b-a55b:free",
  fastModel: "google/gemini-3.1-flash-lite",
  enableAudioRecording: true,
  enableAudioTranscription: true,
  enableJudge: true,
  enableQuestionGen: true,
  enableChatbot: true,
  speakReplies: true,
  replyVoice: "",
  targetLevel: "em",
  interviewMinutes: 45,
  enableCurveballs: true,
  enableCanvasNudges: true,
  enableCodeRunning: true,
  enableAiPartner: true,
  conversationSilenceMs: 2000,
  conversationReaskSeconds: 20,
  conversationThinkingSeconds: 120,
  conversationBargeIn: true,
  ttsEngine: "kokoro",
  kokoroVoice: "bm_george",
  backupEnabled: true,
  backupDir: "~/SolveOutLoud",
  feedbackEnabled: false,
  feedbackRepoPath: "",
  feedbackFolder: "interview-feedback",
  interviewerName: "Hobbs",
  localInterviewerModel: "",
  localJudgeModel: "",
};