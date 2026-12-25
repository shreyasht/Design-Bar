import { useCallback, useEffect, useRef, useState } from "react";
import { whoYouGet, type PersonalityPick } from "../../entities/personality";
import type { TargetLevel } from "../../entities/settings/model/types";
import {
  EXTENSION_MINUTES,
  MAX_EXTENSIONS,
  interviewLimitMs,
  type InterviewMeta,
} from "../../entities/recording/model/types";
import type { CodeRun, CodingRecord } from "../../entities/coding";
import type { ChatbotState } from "../../entities/chatbot";
import type { JudgeReport } from "../../features/judge";
import { runJudge, type JudgeStatus } from "../../features/judge";
import { Recorder } from "../../features/recorder";
import {
  loadRecording,
  saveAudioBlob,
  saveRecording,
} from "../../features/recorder";
import type { RecordingSession } from "../../features/recorder";
import type { TranscriptionStatus } from "../../features/recorder";
import { runTranscription } from "../../features/recorder";
import { persistTranscription } from "../../features/recorder";
import { loadAudioBlob } from "../../features/recorder";
import type { ExcalidrawElementData } from "../../shared/types";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import { scenePicture } from "../../shared/lib/canvas/scenePicture";
import {
  clearRecordingDraft,
  loadAudioParts,
  loadRecordingDraft,
  type RecordingDraft,
} from "../../shared/lib/storage/sessionDrafts";

const DRAFT_SAVE_INTERVAL_MS = 2000;

type SceneState = {
  elements: readonly ExcalidrawElementData[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
};

type RecordingProcessOptions = {
  openRouterApiKey: string;
  smartModel: string;
  /** The level in Settings, for interviews that were started without picking one. */
  targetLevel?: TargetLevel;
  /** The level picked for the open interview. */
  levelRef: React.MutableRefObject<TargetLevel | undefined>;
  /** The interviewer picked for it. */
  personalityRef: React.MutableRefObject<PersonalityPick | undefined>;
  geminiApiKey: string;
  audioModel: string;
  enableAudioRecording: boolean;
  interviewMinutes?: number;
  /** Score each session automatically when it ends (after transcription). */
  autoJudge?: boolean;
  /** Called whenever a session gets a judge report (e.g. to save a scorecard). */
  onSessionJudged?: (session: RecordingSession, report: JudgeReport) => void;
  chatbotStateRef: React.MutableRefObject<ChatbotState>;
  refreshRecordings: (canvasId?: string) => Promise<unknown>;
  setSelectedRecording: (session: RecordingSession | undefined | ((prev: RecordingSession | undefined) => RecordingSession | undefined)) => void;
};

export function useRecordingProcess(options: RecordingProcessOptions) {
  const {
    openRouterApiKey,
    smartModel,
    targetLevel,
    levelRef,
    personalityRef,
    geminiApiKey,
    audioModel,
    enableAudioRecording,
    interviewMinutes = 45,
    autoJudge = false,
    onSessionJudged,
    chatbotStateRef,
    refreshRecordings,
    setSelectedRecording,
  } = options;

  const recorderRef = useRef(new Recorder());
  // The microphone can take a while to open; by then you may have left the page.
  const goneRef = useRef(false);
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
    };
  }, []);
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [durationMs, setDurationMs] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number>();
  const [lastSession, setLastSession] = useState<RecordingSession>();
  const [transcriptionStatus, setTranscriptionStatus] = useState<TranscriptionStatus>({ state: "idle" });
  const [judgeStatus, setJudgeStatus] = useState<JudgeStatus>({ state: "idle" });
  const [judgeReport, setJudgeReport] = useState<JudgeReport>();
  const [showJudgeReport, setShowJudgeReport] = useState(false);
  const [unfinishedDraft, setUnfinishedDraft] = useState<RecordingDraft>();
  const [interview, setInterview] = useState<InterviewMeta>();

  const updateInterview = useCallback((patch: Partial<InterviewMeta>) => {
    const next = recorderRef.current.updateInterview(patch);
    setInterview(next);
    void recorderRef.current.persist();
    return next;
  }, []);

  /** Add 45 minutes to the interview clock, at most twice. Returns false if no extension is left. */
  const extendTime = useCallback(() => {
    const current = recorderRef.current.getInterview();
    if (!current || current.extensions >= MAX_EXTENSIONS) return false;
    const next = updateInterview({ extensions: current.extensions + 1 });
    recorderRef.current.recordCustomEvent(
      "interviewer_pacing",
      `Candidate extended the time by ${EXTENSION_MINUTES} minutes (${next?.extensions}/${MAX_EXTENSIONS}); new limit ${next ? interviewLimitMs(next) / 60_000 : "?"} minutes`,
    );
    return true;
  }, [updateInterview]);

  // Save the recording in progress every couple of seconds, and when the tab is
  // hidden or closed, so a refresh or crash loses at most a moment of it.
  useEffect(() => {
    if (!isRecording) return undefined;
    const save = () => void recorderRef.current.persist();
    const interval = window.setInterval(save, DRAFT_SAVE_INTERVAL_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    // Leaving Solve Out Loud altogether, say with two quick presses of Back: the browser asks first.
    // (Electron would refuse to close the window without saying why.)
    const onUnload = (event: BeforeUnloadEvent) => {
      save();
      if (!navigator.userAgent.includes("Electron")) event.preventDefault();
    };
    window.addEventListener("pagehide", save);
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [isRecording]);

  /** Look for an unfinished recording saved for this canvas (after a refresh or crash). */
  const checkForUnfinishedRecording = useCallback(async (canvasId: string) => {
    if (recorderRef.current.sessionId) return;
    const draft = await loadRecordingDraft(canvasId);
    setUnfinishedDraft(draft && draft.events.length > 0 ? draft : undefined);
    if (draft && draft.events.length === 0) {
      await clearRecordingDraft(canvasId, draft.sessionId);
    }
  }, []);

  const resumeUnfinishedRecording = useCallback(
    async (scene: SceneState) => {
      const draft = unfinishedDraft;
      if (!draft) return;
      setUnfinishedDraft(undefined);
      const priorAudio = await loadAudioParts(draft);
      await recorderRef.current.restore(draft, priorAudio, scene, enableAudioRecording);
      if (goneRef.current) return recorderRef.current.leave();
      setInterview(recorderRef.current.getInterview());
      setIsRecording(true);
      setIsPaused(false);
      setStartedAtMs(recorderRef.current.startedAtMs);
      setDurationMs(
        Date.now() - (recorderRef.current.startedAtMs ?? Date.now()) - recorderRef.current.totalPausedMs,
      );
      setLastSession(undefined);
    },
    [unfinishedDraft, enableAudioRecording],
  );

  const discardUnfinishedRecording = useCallback(async () => {
    const draft = unfinishedDraft;
    setUnfinishedDraft(undefined);
    if (draft) await clearRecordingDraft(draft.canvasId, draft.sessionId);
  }, [unfinishedDraft]);

  useEffect(() => {
    if (!isRecording) {
      return undefined;
    }

    const interval = window.setInterval(() => {
      const startedAtMs = recorderRef.current.startedAtMs;
      if (startedAtMs) {
        setDurationMs(Date.now() - startedAtMs - recorderRef.current.totalPausedMs);
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [isRecording]);

  const startRecording = useCallback(
    async (canvasId: string, canvasName: string, scene: SceneState, coding?: CodingRecord) => {
      // Pressed again while the browser was still asking for the microphone.
      if (recorderRef.current.sessionId) return;
      await recorderRef.current.start(
        canvasId,
        canvasName,
        scene,
        enableAudioRecording,
        chatbotStateRef.current.interviewQuestionFull || undefined,
        interviewMinutes,
        coding,
      );
      if (goneRef.current) {
        await recorderRef.current.stop(scene);
        return;
      }
      if (levelRef.current) recorderRef.current.updateInterview({ level: levelRef.current });
      const personality = whoYouGet(personalityRef.current);
      if (personality) recorderRef.current.updateInterview({ personality });
      setInterview(recorderRef.current.getInterview());
      setIsRecording(true);
      setIsPaused(false);
      setDurationMs(0);
      setStartedAtMs(recorderRef.current.startedAtMs);
      setLastSession(undefined);
    },
    [enableAudioRecording, chatbotStateRef, interviewMinutes, levelRef, personalityRef],
  );

  /** Leave the interview unfinished, to resume when it's opened again. The page goes away right after. */
  const leaveRecording = useCallback(() => recorderRef.current.leave(), []);

  const pauseRecording = useCallback(() => {
    recorderRef.current.pause();
    setIsPaused(true);
  }, []);

  const resumeRecording = useCallback(() => {
    recorderRef.current.resume();
    setIsPaused(false);
  }, []);

  // Set below once runJudgeEvaluation exists; lets stopRecording start the judge.
  const autoJudgeRef = useRef<(session: RecordingSession) => void>();
  const onSessionJudgedRef = useRef(onSessionJudged);
  onSessionJudgedRef.current = onSessionJudged;

  const stopRecording = useCallback(
    async (scene: SceneState) => {
      const session = await recorderRef.current.stop(scene);
      setInterview(undefined);
      setIsRecording(false);
      setIsPaused(false);
      setDurationMs(0);
      setStartedAtMs(undefined);
      if (session) {
        if (chatbotStateRef.current.messages.length > 0) {
          session.chatHistory = chatbotStateRef.current.messages;
          await saveRecording(session.canvasId, session);
        }
        setLastSession(session);
        if (session.audioBlob) {
          await saveAudioBlob(session.canvasId, session.sessionId, session.audioBlob);
        }
        if (session.audioBlob && geminiApiKey) {
          runTranscription(
            geminiApiKey,
            audioModel,
            session.audioBlob,
            session.sessionId,
            setTranscriptionStatus,
          )
            .then(async (segments) => {
              await persistTranscription(session.canvasId, session.sessionId, segments);
              await refreshRecordings(session.canvasId);
              const updated = await loadRecording(session.canvasId, session.sessionId);
              setLastSession((prev) =>
                prev?.sessionId === session.sessionId ? updated : prev,
              );
              setSelectedRecording((prev) =>
                prev?.sessionId === session.sessionId ? updated : prev,
              );
              if (autoJudge) autoJudgeRef.current?.(updated);
            })
            .catch((err) => {
              console.error("Transcription failed:", err);
              if (autoJudge) autoJudgeRef.current?.(session);
            });
        } else if (autoJudge) {
          autoJudgeRef.current?.(session);
        }
        await refreshRecordings(session.canvasId);
      }
      return session;
    },
    [chatbotStateRef, geminiApiKey, audioModel, refreshRecordings, setSelectedRecording, autoJudge],
  );

  const runJudgeEvaluation = useCallback(
    async (session: RecordingSession) => {
      if (!openRouterApiKey) return;
      try {
        const report = await runJudge(
          openRouterApiKey,
          smartModel,
          session,
          setJudgeStatus,
          session.interview?.level ?? targetLevel,
          LOCAL_AI && !session.coding ? await scenePicture(session.finalScene.elements) : undefined,
        );
        await window.recordingAPI.saveJudge(session.canvasId, session.sessionId, report);
        setJudgeReport(report);
        setShowJudgeReport(true);
        onSessionJudgedRef.current?.(session, report);
      } catch {
        // error status already set by runJudge
      }
    },
    [openRouterApiKey, smartModel, targetLevel],
  );

  autoJudgeRef.current = (session) => void runJudgeEvaluation(session);

  const retryTranscription = useCallback(
    async (session: RecordingSession) => {
      if (!session.hasAudio) return;
      if (!geminiApiKey) {
        setTranscriptionStatus({
          state: "error",
          sessionId: session.sessionId,
          error: "Gemini API key is required for audio transcription. Please configure it in Settings.",
        });
        return;
      }
      const blob = await loadAudioBlob(session.canvasId, session.sessionId, session.audioMimeType);
      if (!blob) {
        setTranscriptionStatus({
          state: "error",
          sessionId: session.sessionId,
          error: "Audio file could not be found for this session.",
        });
        return;
      }
      try {
        const segments = await runTranscription(
          geminiApiKey,
          audioModel,
          blob,
          session.sessionId,
          setTranscriptionStatus,
        );
        await persistTranscription(session.canvasId, session.sessionId, segments);
        await refreshRecordings(session.canvasId);
        const updated = await loadRecording(session.canvasId, session.sessionId);
        setLastSession((prev) =>
          prev?.sessionId === session.sessionId ? updated : prev,
        );
        setSelectedRecording((prev) =>
          prev?.sessionId === session.sessionId ? updated : prev,
        );
      } catch (err) {
        console.error("Transcription retry failed:", err);
        setTranscriptionStatus({
          state: "error",
          sessionId: session.sessionId,
          error: err instanceof Error ? err.message : "Failed to save transcription",
        });
      }
    },
    [geminiApiKey, audioModel, refreshRecordings, setSelectedRecording, setTranscriptionStatus, setLastSession],
  );

  const finishUnfinishedRecording = useCallback(
    async (scene: SceneState) => {
      const draft = unfinishedDraft;
      if (!draft) return;
      setUnfinishedDraft(undefined);
      const priorAudio = await loadAudioParts(draft);
      await recorderRef.current.restore(draft, priorAudio, scene, false, { markResumed: false });
      // Marks the session as not completed in its scorecard.
      recorderRef.current.updateInterview({ savedAfterInterruption: true });
      await stopRecording(scene);
    },
    [unfinishedDraft, stopRecording],
  );

  const recordChange = useCallback((scene: SceneState) => {
    recorderRef.current.recordChange(scene);
  }, []);

  const recordCustomEvent = useCallback((action: Parameters<Recorder["recordCustomEvent"]>[0], summary: string) => {
    recorderRef.current.recordCustomEvent(action, summary);
  }, []);

  const recordCode = useCallback((code: string) => recorderRef.current.recordCode(code), []);
  const recordPartnerCode = useCallback((code: string) => recorderRef.current.recordPartnerCode(code), []);
  const recordRun = useCallback((run: CodeRun, summary: string) => recorderRef.current.recordRun(run, summary), []);

  return {
    isRecording,
    isPaused,
    durationMs,
    startedAtMs,
    lastSession,
    setLastSession,
    transcriptionStatus,
    judgeStatus,
    judgeReport,
    setJudgeReport,
    showJudgeReport,
    setShowJudgeReport,
    startRecording,
    leaveRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    runJudgeEvaluation,
    retryTranscription,
    recordChange,
    recordCustomEvent,
    recordCode,
    recordPartnerCode,
    recordRun,
    interview,
    updateInterview,
    extendTime,
    getActiveDurationMs: () => recorderRef.current.activeDurationMs,
    unfinishedDraft,
    checkForUnfinishedRecording,
    resumeUnfinishedRecording,
    discardUnfinishedRecording,
    finishUnfinishedRecording,
  };
}
