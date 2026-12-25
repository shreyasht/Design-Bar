import { rounded } from "../../../shared/utils/utils";
import { AudioRecorder, type AudioChunk } from "../../../shared/lib/audio/AudioRecorder";
import {
  coalesceInteractionEvents,
  diffSnapshots,
  type InternalInteractionEvent,
  type SceneSnapshot,
} from "./diff";
import { saveRecording } from "./RecordingStore";
import {
  clearRecordingDraft,
  saveAudioPiece,
  saveRecordingDraft,
  type AudioPartInfo,
  type RecordingDraft,
} from "../../../shared/lib/storage/sessionDrafts";
import { mergeAudioParts } from "../../../shared/lib/audio/mergeAudio";
import type { InteractionEvent, RecordingSession, RecordedAction } from "./types";
import type { CodeRun, CodingRecord } from "../../../entities/coding";
import { lineDiff } from "../../../shared/utils/lineDiff";
import type { InterviewMeta } from "../../../entities/recording/model/types";
import type { ExcalidrawElementData } from "../../../shared/types";

type SceneInput = {
  elements: readonly ExcalidrawElementData[];
  appState: Record<string, unknown>;
};

type ActiveSession = {
  sessionId: string;
  canvasId: string;
  canvasName: string;
  question?: string;
  startedAt: string;
  startedAtMs: number;
  events: InternalInteractionEvent[];
  audioFailed?: boolean;
  pausedAtMs?: number;
  totalPausedMs: number;
  coding?: CodingRecord;
};

const SNAPSHOT_INTERVAL = 10;

/** Code is kept once you stop typing for a moment, and at least this often while you type. */
const CODE_SETTLED_MS = 4_000;
const CODE_SPACING_MS = 10_000;
const CODE_LATEST_MS = 20_000;

const RECORDING_SCHEMA_VERSION = "1.3";

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ?? `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;

function snapshot(scene: SceneInput): SceneSnapshot {
  return {
    elements: scene.elements as unknown as SceneSnapshot["elements"],
    appState: scene.appState,
  };
}

function sanitizeRecordingValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeRecordingValue);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, nestedValue]) => [
      key,
      sanitizeRecordingValue(nestedValue),
    ]),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function addValue(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  key: string,
  options: { defaultValue?: unknown; round?: boolean } = {},
) {
  if (!(key in source)) {
    return;
  }

  const value = options.round ? rounded(source[key]) : source[key];
  if (value == null) {
    return;
  }

  if ("defaultValue" in options && value === options.defaultValue) {
    return;
  }

  target[key] = value;
}

function compactBinding(value: unknown) {
  if (!isRecord(value) || typeof value.elementId !== "string") {
    return undefined;
  }

  return { elementId: value.elementId };
}

function compactPoints(value: unknown) {
  if (!Array.isArray(value)) {
    return undefined;
  }

  return value.map((point) =>
    Array.isArray(point) ? point.map((coordinate) => rounded(coordinate)) : point,
  );
}

function compactSceneElement(value: unknown) {
  if (!isRecord(value) || value.isDeleted === true) {
    return undefined;
  }

  const compact: Record<string, unknown> = {};
  addValue(compact, value, "id");
  addValue(compact, value, "type");
  addValue(compact, value, "x", { round: true });
  addValue(compact, value, "y", { round: true });
  addValue(compact, value, "width", { round: true });
  addValue(compact, value, "height", { round: true });
  addValue(compact, value, "angle", { defaultValue: 0, round: true });

  addValue(compact, value, "strokeColor");
  addValue(compact, value, "backgroundColor", { defaultValue: "transparent" });
  addValue(compact, value, "fillStyle", { defaultValue: "solid" });
  addValue(compact, value, "strokeWidth", { defaultValue: 2 });
  addValue(compact, value, "strokeStyle", { defaultValue: "solid" });
  addValue(compact, value, "roughness", { defaultValue: 1 });
  addValue(compact, value, "opacity", { defaultValue: 100 });

  // Needed to read the diagram back: icon groups and frame titles.
  if (Array.isArray(value.groupIds) && value.groupIds.length > 0) compact.groupIds = value.groupIds;
  addValue(compact, value, "name");
  addValue(compact, value, "text");
  addValue(compact, value, "originalText");
  addValue(compact, value, "containerId");
  addValue(compact, value, "baseline");
  addValue(compact, value, "fontSize");
  addValue(compact, value, "fontFamily");
  addValue(compact, value, "textAlign");
  addValue(compact, value, "verticalAlign");
  addValue(compact, value, "lineHeight");
  addValue(compact, value, "autoResize");
  addValue(compact, value, "boundElements");

  const points = compactPoints(value.points);
  if (points) {
    compact.points = points;
  }

  const startBinding = compactBinding(value.startBinding);
  if (startBinding) {
    compact.startBinding = startBinding;
  }

  const endBinding = compactBinding(value.endBinding);
  if (endBinding) {
    compact.endBinding = endBinding;
  }

  addValue(compact, value, "startArrowhead");
  addValue(compact, value, "endArrowhead");
  addValue(compact, value, "elbowed", { defaultValue: false });

  return sanitizeRecordingValue(compact);
}

function compactSceneElements(elements: readonly ExcalidrawElementData[]): ExcalidrawElementData[] {
  return elements.map(compactSceneElement).filter((element): element is ExcalidrawElementData => element != null);
}

function compactEvents(events: InternalInteractionEvent[]): InteractionEvent[] {
  const EPHEMERAL_WINDOW_MS = 2000;
  const created = new Map<string, { index: number; elapsedMs: number; hadText: boolean }>();
  const removed = new Set<number>();

  for (let i = 0; i < events.length; i++) {
    const event = events[i];

    if (event.action === "element_created" && event.elementId) {
      const text = String(event.snapshot?.text ?? "");
      created.set(event.elementId, {
        index: i,
        elapsedMs: event.elapsedMs,
        hadText: text.length > 0,
      });
      continue;
    }

    if (event.action === "text_edited" && event.elementId) {
      const info = created.get(event.elementId);
      if (info) {
        info.hadText = true;
      }
      continue;
    }

    if (event.action === "element_deleted" && event.elementId) {
      const info = created.get(event.elementId);
      if (
        info &&
        !info.hadText &&
        event.elapsedMs - info.elapsedMs <= EPHEMERAL_WINDOW_MS
      ) {
        removed.add(info.index);
        removed.add(i);
      }
      created.delete(event.elementId);
      continue;
    }
  }

  const filtered = events.filter((_, i) => !removed.has(i));

  return filtered.map((event, index) => {
    const { changes: _changes, snapshot, ...recordedEvent } = event;
    const seq = index + 1;
    const shouldKeepSnapshot = seq === 1 || seq % SNAPSHOT_INTERVAL === 0;

    return {
      ...recordedEvent,
      seq,
      ...(shouldKeepSnapshot && snapshot
        ? { snapshot: sanitizeRecordingValue(snapshot) as Record<string, unknown> }
        : {}),
    };
  });
}

export class Recorder {
  private activeSession?: ActiveSession;
  private previousSnapshot?: SceneSnapshot;
  private audioRecorder = new AudioRecorder();
  // Crash safety: audio parts already saved (one per continuous stretch) and
  // audio from before a resume, kept as separate files and joined on stop.
  private audioEnabled = false;
  private audioParts: AudioPartInfo[] = [];
  private priorAudio: Blob[] = [];
  private persistChain: Promise<void> = Promise.resolve();
  private interview?: InterviewMeta;
  private codeTimer?: ReturnType<typeof setTimeout>;

  getInterview(): InterviewMeta | undefined {
    return this.interview ? { ...this.interview, nudges: [...this.interview.nudges] } : undefined;
  }

  updateInterview(patch: Partial<InterviewMeta>): InterviewMeta | undefined {
    if (!this.interview) return undefined;
    this.interview = { ...this.interview, ...patch };
    return this.getInterview();
  }

  /** Recording time so far, pauses excluded. */
  get activeDurationMs(): number {
    if (!this.activeSession) return 0;
    return Date.now() - this.activeSession.startedAtMs - this.totalPausedMs;
  }

  get sessionId() {
    return this.activeSession?.sessionId;
  }

  get canvasId() {
    return this.activeSession?.canvasId;
  }

  /** Save the recording so far (events + new audio) so it survives a refresh or crash. */
  persist(): Promise<void> {
    this.persistChain = this.persistChain
      .then(() => this.persistNow())
      .catch((err) => console.warn("Could not save recording draft:", err));
    return this.persistChain;
  }

  private async persistNow(): Promise<void> {
    const session = this.activeSession;
    if (!session) return;
    const fresh = this.audioRecorder.drainUnsaved();
    const part = this.audioParts.length - 1;
    if (fresh.length && part >= 0) {
      const info = this.audioParts[part];
      info.mimeType = info.mimeType || this.audioRecorder.mimeType;
      await saveAudioPiece(session.sessionId, part, info.pieces, new Blob(fresh, { type: info.mimeType }));
      info.pieces += 1;
    }
    if (this.activeSession !== session) return; // stopped meanwhile
    const draft: RecordingDraft = {
      sessionId: session.sessionId,
      canvasId: session.canvasId,
      canvasName: session.canvasName,
      question: session.question,
      startedAt: session.startedAt,
      startedAtMs: session.startedAtMs,
      totalPausedMs: session.totalPausedMs,
      pausedAtMs: session.pausedAtMs,
      events: sanitizeRecordingValue(session.events) as unknown[],
      audioEnabled: this.audioEnabled,
      audioParts: this.audioParts.map((p) => ({ ...p })),
      interview: this.getInterview(),
      ...(session.coding && { coding: { ...session.coding } }),
      savedAtMs: Date.now(),
    };
    await saveRecordingDraft(draft);
  }

  /**
   * Continue an unfinished recording from a saved draft. The time the app was
   * closed is skipped, so the interview clock carries on where it stopped.
   */
  async restore(
    draft: RecordingDraft,
    priorAudio: Blob[],
    scene: SceneInput,
    enableAudio: boolean,
    options: { markResumed?: boolean } = {},
  ) {
    const now = Date.now();
    const gap = Math.max(0, now - draft.savedAtMs);
    const pausedAtCrash = draft.pausedAtMs ? Math.max(0, draft.savedAtMs - draft.pausedAtMs) : 0;
    this.activeSession = {
      sessionId: draft.sessionId,
      canvasId: draft.canvasId,
      canvasName: draft.canvasName,
      question: draft.question,
      startedAt: draft.startedAt,
      startedAtMs: draft.startedAtMs + gap,
      events: draft.events as InternalInteractionEvent[],
      totalPausedMs: draft.totalPausedMs + pausedAtCrash,
      ...(draft.coding && { coding: { ...draft.coding } }),
    };
    this.previousSnapshot = snapshot(scene);
    this.priorAudio = priorAudio.filter((b) => b.size > 0);
    this.audioParts = draft.audioParts.map((p) => ({ ...p }));
    this.audioEnabled = draft.audioEnabled && enableAudio;
    this.interview = draft.interview
      ? { ...draft.interview, nudges: [...draft.interview.nudges] }
      : { baseMinutes: 45, extensions: 0, nudges: [] };
    if (this.audioEnabled) {
      try {
        await this.audioRecorder.start();
        this.audioParts.push({
          offsetMs: now - this.activeSession.startedAtMs,
          pieces: 0,
          mimeType: this.audioRecorder.mimeType,
        });
      } catch {
        this.activeSession.audioFailed = true;
      }
    }
    if (options.markResumed !== false) {
      this.recordCustomEvent("recording_resumed", "Recording resumed after the app was closed or reloaded");
    }
    await this.persist();
    return this.activeSession;
  }

  /** Put the recording down to resume later: it's kept as it would be after a refresh, and the microphone is let go. */
  async leave() {
    if (!this.activeSession) return;
    this.keepCode();
    this.recordCustomEvent("recording_left", "Left the interview to carry on later");
    await this.persist();
    this.activeSession = undefined;
    if (this.audioRecorder.isRecording || this.audioRecorder.isPaused) {
      await this.audioRecorder.stop();
    }
  }

  get startedAtMs() {
    return this.activeSession?.startedAtMs;
  }

  get totalPausedMs() {
    if (!this.activeSession) return 0;
    const currentPauseMs = this.activeSession.pausedAtMs ? Date.now() - this.activeSession.pausedAtMs : 0;
    return this.activeSession.totalPausedMs + currentPauseMs;
  }

  async start(
    canvasId: string,
    canvasName: string,
    scene: SceneInput,
    enableAudio = false,
    question?: string,
    interviewMinutes = 45,
    coding?: CodingRecord,
  ) {
    this.interview = { baseMinutes: interviewMinutes, extensions: 0, nudges: [] };
    const now = Date.now();
    this.activeSession = {
      sessionId: makeId(),
      canvasId,
      canvasName,
      question,
      startedAt: new Date(now).toISOString(),
      startedAtMs: now,
      events: [],
      totalPausedMs: 0,
      ...(coding && { coding: { ...coding } }),
    };
    this.previousSnapshot = snapshot(scene);
    this.priorAudio = [];
    this.audioParts = [];
    this.audioEnabled = enableAudio;

    if (enableAudio) {
      try {
        await this.audioRecorder.start();
        this.audioParts.push({ offsetMs: 0, pieces: 0, mimeType: this.audioRecorder.mimeType });
      } catch {
        if (this.activeSession) {
          this.activeSession.audioFailed = true;
        }
      }
    }

    return this.activeSession;
  }

  recordChange(scene: SceneInput) {
    const currentSnapshot = snapshot(scene);
    if (!this.activeSession || this.activeSession.pausedAtMs) {
      this.previousSnapshot = currentSnapshot;
      return [];
    }

    const drafts = diffSnapshots(this.previousSnapshot, currentSnapshot);
    const now = Date.now();
    const nextEvents = drafts.map<InternalInteractionEvent>((draft, index) => ({
      ...draft,
      seq: this.activeSession!.events.length + index + 1,
      timestamp: new Date(now).toISOString(),
      elapsedMs: this.activeDurationMs,
    }));

    this.activeSession.events = coalesceInteractionEvents([
      ...this.activeSession.events,
      ...nextEvents,
    ]);
    this.previousSnapshot = currentSnapshot;
    return this.activeSession.events;
  }

  pause(): void {
    if (!this.activeSession || this.activeSession.pausedAtMs) return;
    this.activeSession.pausedAtMs = Date.now();
    this.audioRecorder.pause();
  }

  resume(): void {
    if (!this.activeSession || !this.activeSession.pausedAtMs) return;
    this.activeSession.totalPausedMs += Date.now() - this.activeSession.pausedAtMs;
    this.activeSession.pausedAtMs = undefined;
    this.audioRecorder.resume();
  }

  recordCustomEvent(action: RecordedAction, summary: string, extra?: Pick<InteractionEvent, "code" | "run" | "by">): void {
    if (!this.activeSession) return;
    const now = Date.now();
    this.activeSession.events.push({
      seq: this.activeSession.events.length + 1,
      action,
      summary,
      timestamp: new Date(now).toISOString(),
      elapsedMs: this.activeDurationMs,
      ...extra,
    });
  }

  /** Follows the code as it's typed. A copy goes on the timeline whenever it settles. */
  recordCode(code: string): void {
    const coding = this.activeSession?.coding;
    if (!coding) return;
    coding.code = code;
    clearTimeout(this.codeTimer);
    const sinceKept = this.activeDurationMs - (this.lastKeptCode().elapsedMs ?? 0);
    if (sinceKept >= CODE_LATEST_MS) this.keepCode();
    else this.codeTimer = setTimeout(() => this.keepCode(), Math.max(CODE_SETTLED_MS, CODE_SPACING_MS - sinceKept));
  }

  /** What the AI partner wrote is a change of its own, apart from what the candidate typed before and after it. */
  recordPartnerCode(code: string): void {
    const coding = this.activeSession?.coding;
    if (!coding) return;
    this.keepCode();
    coding.code = code;
    const { added, removed } = lineDiff(this.lastKeptCode().code, code);
    this.recordCustomEvent("code_changed", `AI partner: ${added.length} lines added, ${removed.length} removed`, { code, by: "partner" });
  }

  recordRun(run: CodeRun, summary: string): void {
    if (!this.activeSession) return;
    this.keepCode();
    this.recordCustomEvent("code_run", summary, { run });
  }

  private lastKeptCode(): { code: string; elapsedMs?: number } {
    const kept = [...(this.activeSession?.events ?? [])].reverse().find((e) => e.action === "code_changed");
    return { code: kept?.code ?? this.activeSession?.coding?.startCode ?? "", elapsedMs: kept?.elapsedMs };
  }

  private keepCode(): void {
    clearTimeout(this.codeTimer);
    const code = this.activeSession?.coding?.code;
    if (code === undefined || this.activeSession?.pausedAtMs) return;
    const before = this.lastKeptCode().code;
    if (code === before) return;
    const { added, removed } = lineDiff(before, code);
    this.recordCustomEvent("code_changed", `Code: ${added.length} lines added, ${removed.length} removed`, { code });
  }

  async stop(scene: SceneInput) {
    if (!this.activeSession) {
      return undefined;
    }
    this.keepCode();

    // Nothing happened, or it was started by mistake: in the first minute only Hobbs said something.
    const startedByMistake =
      this.activeDurationMs < 60_000 && this.activeSession.events.every((e) => e.action === "interviewer_response");
    if (startedByMistake || this.activeSession.events.length === 0) {
      const { canvasId, sessionId } = this.activeSession;
      if (this.audioRecorder.isRecording || this.audioRecorder.isPaused) {
        await this.audioRecorder.stop();
      }
      this.activeSession = undefined;
      this.previousSnapshot = snapshot(scene);
      await clearRecordingDraft(canvasId, sessionId);
      return undefined;
    }

    let audioBlob: Blob | undefined;
    let audioChunks: AudioChunk[] | undefined;
    if (this.audioRecorder.isRecording || this.audioRecorder.isPaused) {
      const result = await this.audioRecorder.stop();
      audioBlob = result.blob;
      audioChunks = result.chunks;
    }
    if (this.priorAudio.length > 0) {
      // Resumed recording: join the audio from before and after the resume.
      const merged = await mergeAudioParts(audioBlob ? [...this.priorAudio, audioBlob] : this.priorAudio);
      if (merged && merged !== audioBlob) {
        audioBlob = merged;
        audioChunks = undefined;
      }
    }
    this.priorAudio = [];

    const endedAtMs = Date.now();
    const pausedMs = this.activeSession.pausedAtMs
      ? endedAtMs - this.activeSession.pausedAtMs
      : 0;
    const totalPausedMs = this.activeSession.totalPausedMs + pausedMs;
    const events = compactEvents(this.activeSession.events);
    const session: RecordingSession & { audioBlob?: Blob; audioChunks?: AudioChunk[] } = {
      schemaVersion: RECORDING_SCHEMA_VERSION,
      app: "system-design-ai",
      sessionId: this.activeSession.sessionId,
      canvasId: this.activeSession.canvasId,
      canvasName: this.activeSession.canvasName,
      question: this.activeSession.question,
      startedAt: this.activeSession.startedAt,
      endedAt: new Date(endedAtMs).toISOString(),
      durationMs: endedAtMs - this.activeSession.startedAtMs - totalPausedMs,
      eventCount: events.length,
      events,
      finalScene: {
        elements: compactSceneElements(scene.elements),
        appState: {
          viewBackgroundColor: String(
            scene.appState?.viewBackgroundColor ||
              (scene.appState?.theme === "dark" ? "#121212" : "#ffffff"),
          ),
          theme: String(scene.appState?.theme || "dark"),
        },
      },
      hasAudio: Boolean(audioBlob),
      audioMimeType: audioBlob?.type,
      ...(this.interview && { interview: this.getInterview() }),
      ...(this.activeSession.coding && { coding: this.activeSession.coding }),
    };

    this.activeSession = undefined;
    this.previousSnapshot = snapshot(scene);

    const { audioBlob: _blob, audioChunks: _chunks, ...sessionForSave } = session;
    await saveRecording(session.canvasId, sessionForSave);
    await this.persistChain;
    await clearRecordingDraft(session.canvasId, session.sessionId);

    if (audioBlob) {
      session.audioBlob = audioBlob;
    }
    if (audioChunks) {
      session.audioChunks = audioChunks;
    }
    return session;
  }
}
