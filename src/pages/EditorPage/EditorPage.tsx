import { Excalidraw } from "@excalidraw/excalidraw";
import { Home, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { renameCanvas } from "../../features/canvas/api/CanvasStore";
import { NEW_INTERVIEW_PREFIX } from "../HomePage";
import { createTextElement } from "../../features/canvas";
import { generateQuestion, takePendingQuestion } from "../../features/questions";
import type { QuestionGenStatus } from "../../features/questions";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { BoxOutlines, type OutlineCanvas } from "../../widgets/BoxOutlines";
import { KindIcon } from "../../widgets/KindIcon";
import { CaptionBar, ChatbotPanel } from "../../widgets/ChatbotPanel";
import { ConfirmDialog } from "../../shared/components/ConfirmDialog";
import { JudgeReportDialog } from "../../features/judge";
import { NameDialog } from "../../shared/components/NameDialog";
import { QuestionDialog } from "../../features/questions";
import { RecordingDetail } from "../../features/recorder";
import { Sidebar } from "../../widgets/Sidebar";
import { Toolbar } from "../../widgets/Toolbar";
import { Button } from "../../shared/components/ui/button";
import {
  listRecordings,
  loadRecording,
} from "../../features/recorder";
import type { RecordingSession, RecordingSummary } from "../../features/recorder";
import { useSettings } from "../../app/providers/SettingsProvider";
import type { PersonalityPick } from "../../entities/personality";
import { targetLevelLabels, type TargetLevel } from "../../entities/settings/model/types";
import { isSpeechSupported } from "../../shared/lib/audio/speech";
import { UnfinishedRecordingDialog } from "../../widgets/UnfinishedRecordingDialog";
import { VoiceStateIndicator } from "../../widgets/VoiceStateIndicator";
import { designOpening, generateCurveball, openQuestion, type InterviewTiming } from "../../features/chatbot";
import { EXTENSION_MINUTES, MAX_EXTENSIONS, interviewLimitMs } from "../../entities/recording/model/types";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import type { ChatbotState } from "../../entities/chatbot";
import { useRecordingProcess } from "../../processes/recording";
import { useCanvasProcess } from "../../processes/canvas";
import { useCanvasNudge, useChatbotProcess } from "../../processes/chatbot";
import { DESIGN_PACING, useErrorToasts, useInterviewClock, useInterviewer, useKeepAiLoaded, useLeaveInterview, useScorecards } from "../../processes/interview";
import type { BackHandler } from "../../shared/lib/backButton";
import { buildSceneGraph, sceneGraphText } from "../../shared/lib/canvas/sceneGraph";
import type { ExcalidrawElementData } from "../../shared/types";

type ExcalidrawApi = OutlineCanvas & {
  updateScene: (sceneData: Record<string, unknown>) => void;
};

const storageKey = "system-design-ai.sidebarCollapsed";

function initialCollapsed() {
  return localStorage.getItem(storageKey) === "true";
}

type EditorPageProps = {
  /** Back to the home page. */
  onGoHome?: () => void;
  /** Opens Settings over this page, which stays as it is. */
  onOpenSettings?: () => void;
  /** What the browser's Back button does here. */
  backRef?: MutableRefObject<BackHandler | undefined>;
};

export function EditorPage({ onGoHome, onOpenSettings, backRef }: EditorPageProps = {}) {
  const { settings, updateSettings } = useSettings();
  const excalidrawApiRef = useRef<ExcalidrawApi>();
  const chatbotStateRef = useRef<ChatbotState>({
    isOpen: false,
    interviewQuestion: "",
    interviewQuestionFull: "",
    messages: [],
    isThinking: false,
    isListening: false,
    isTranscribing: false,
    voiceTranscript: "",
  });

  const [recordings, setRecordings] = useState<RecordingSummary[]>([]);
  const [selectedRecording, setSelectedRecording] = useState<RecordingSession>();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialCollapsed);
  const [questionGenStatus, setQuestionGenStatus] = useState<QuestionGenStatus>({ state: "idle" });
  const [questionDialogOpen, setQuestionDialogOpen] = useState(false);

  const refreshRecordings = useCallback(async (canvasId?: string) => {
    const targetCanvasId = canvasId ?? canvas.activeCanvasIdRef.current;
    if (!targetCanvasId) {
      setRecordings([]);
      return [];
    }
    const nextRecordings = await listRecordings(targetCanvasId);
    setRecordings(nextRecordings);
    return nextRecordings;
  }, []);

  const canvasNameRef = useRef<string>();
  const levelRef = useRef<TargetLevel>();
  const personalityRef = useRef<PersonalityPick>();
  const saveScorecard = useScorecards(chatbotStateRef, canvasNameRef);

  const recording = useRecordingProcess({
    openRouterApiKey: settings.openRouterApiKey,
    smartModel: settings.smartModel,
    targetLevel: settings.targetLevel,
    levelRef,
    personalityRef,
    geminiApiKey: settings.geminiApiKey,
    audioModel: settings.audioModel,
    enableAudioRecording: settings.enableAudioRecording,
    interviewMinutes: settings.interviewMinutes,
    autoJudge: LOCAL_AI && settings.enableJudge && settings.feedbackEnabled,
    onSessionJudged: saveScorecard,
    chatbotStateRef,
    refreshRecordings,
    setSelectedRecording,
  });

  const canvas = useCanvasProcess({
    isRecording: recording.isRecording,
    stopRecording: recording.stopRecording,
  });

  canvasNameRef.current = canvas.activeCanvas?.name;
  const level = canvas.activeCanvas?.level;
  levelRef.current = level;
  personalityRef.current = canvas.activeCanvas?.personality;
  /** Who Hobbs is in the interview that's running. */
  const personality = recording.interview?.personality;
  const interviewSettings = useMemo(() => (level ? { ...settings, targetLevel: level } : settings), [settings, level]);

  const getTiming = useCallback((): InterviewTiming | undefined => {
    if (!recording.isRecording || !recording.interview) return undefined;
    return {
      elapsedMs: recording.getActiveDurationMs(),
      limitMs: interviewLimitMs(recording.interview),
      extensions: recording.interview.extensions,
      maxExtensions: MAX_EXTENSIONS,
    };
  }, [recording]);

  /** The canvas as text, for Hobbs. The question itself isn't part of the design, so it's left out. */
  const readCanvas = useCallback(
    () =>
      sceneGraphText(
        buildSceneGraph(canvas.sceneRef.current.elements, { question: chatbotStateRef.current.interviewQuestionFull }),
      ),
    [canvas.sceneRef],
  );

  const chatbot = useChatbotProcess({
    settings: interviewSettings,
    chatbotStateRef,
    startedAtMs: recording.startedAtMs,
    getTiming,
    readCanvas,
    personality,
    paused: recording.isPaused,
    canvasId: canvas.activeCanvasId,
    onRecordCustomEvent: (action, summary) => {
      if (recording.isRecording) {
        recording.recordCustomEvent(action, summary);
      }
    },
  });

  useCanvasNudge({
    settings: interviewSettings,
    sessionKey: recording.startedAtMs,
    running: settings.enableChatbot && recording.isRecording && !recording.isPaused,
    getClock: getTiming,
    readCanvas,
    chatbotStateRef,
    canSpeakUp: chatbot.canSpeakUp,
    say: chatbot.nudge,
  });

  useKeepAiLoaded(recording.isRecording);

  useEffect(() => {
    localStorage.setItem(storageKey, String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    document.documentElement.dataset.theme = canvas.activeTheme;
  }, [canvas.activeTheme]);

  useEffect(() => {
    if (canvas.activeCanvasId) {
      void refreshRecordings(canvas.activeCanvasId);
    }
  }, [canvas.activeCanvasId, refreshRecordings]);

  // After a refresh, crash or closed tab, offer to continue an unfinished recording.
  const { checkForUnfinishedRecording } = recording;
  useEffect(() => {
    if (canvas.activeCanvasId && !canvas.loading) {
      void checkForUnfinishedRecording(canvas.activeCanvasId);
    }
  }, [canvas.activeCanvasId, canvas.loading, checkForUnfinishedRecording]);

  const interviewer = useInterviewer({
    recording,
    chatbot,
    enabled: settings.enableChatbot,
    welcome: () => {
      const { interviewQuestion, interviewQuestionFull } = chatbotStateRef.current;
      return designOpening(settings.interviewerName || "Hobbs", interviewQuestion, interviewQuestionFull, personality);
    },
  });

  useInterviewClock({
    recording,
    chatbot,
    chatbotStateRef,
    pacing: DESIGN_PACING,
    curveball: {
      enabled: settings.enableCurveballs,
      isDue: ({ elapsedMs, leftMs, meta }) => elapsedMs >= meta.baseMinutes * 60_000 * 0.5 && leftMs > 5 * 60_000,
      write: () =>
        generateCurveball(
          settings.openRouterApiKey,
          settings.fastModel,
          chatbotStateRef.current.interviewQuestionFull || chatbotStateRef.current.interviewQuestion,
          chatbotStateRef.current.messages,
        ),
    },
  });

  function handleExtendTime() {
    const before = recording.interview;
    if (!before || before.extensions >= MAX_EXTENSIONS) return;
    if (recording.extendTime()) {
      const totalMin = before.baseMinutes + (before.extensions + 1) * EXTENSION_MINUTES;
      chatbot.addInterviewerMessage(
        `Sure, let's take another ${EXTENSION_MINUTES} minutes. That gives us ${totalMin} minutes in total.`,
        null,
      );
    }
  }

  useErrorToasts();

  const handleSceneChange = useCallback(
    (elements: readonly ExcalidrawElementData[], appState: Record<string, unknown>, files: Record<string, unknown>) => {
      canvas.handleSceneChange(elements, appState, files);
      recording.recordChange(canvas.sceneRef.current);
    },
    [canvas.handleSceneChange, recording.recordChange],
  );

  const handleThemeChange = useCallback(
    (theme: "dark" | "light") => {
      canvas.handleThemeChange(theme);
      excalidrawApiRef.current?.updateScene({ appState: { theme } });
    },
    [canvas.handleThemeChange],
  );

  async function handleOpenRecording(recordingSummary: RecordingSummary) {
    const session = await loadRecording(recordingSummary.canvasId, recordingSummary.sessionId);
    setSelectedRecording(session);
    const loadedReport = await window.recordingAPI.loadJudge(recordingSummary.canvasId, recordingSummary.sessionId);
    recording.setJudgeReport(loadedReport ?? undefined);
  }

  const leaving = useLeaveInterview({
    recording,
    putAway: async () => {
      chatbot.stopConversation();
      await canvas.flushSave();
    },
    onGoHome,
    backRef,
  });

  async function handleJudge() {
    if (!recording.lastSession) return;
    await recording.runJudgeEvaluation(recording.lastSession);
  }

  async function handleConfirmGenerate(domain: string | null, context: string) {
    if (!settings.openRouterApiKey || !canvas.activeCanvasId) return;

    setQuestionGenStatus({ state: "generating" });
    try {
      const { title, full } = await generateQuestion(
        settings.openRouterApiKey,
        settings.fastModel,
        { domain, context },
      );

      const textElement = await createTextElement({ text: full, x: 100, y: 90, fontSize: 28, theme: canvas.activeTheme });
      const currentElements = excalidrawApiRef.current?.getSceneElements() ?? [];
      excalidrawApiRef.current?.updateScene({
        elements: [...currentElements, textElement],
      });

      if (recording.isRecording) {
        recording.recordCustomEvent(
          "question_generated",
          `Interview question: ${title}`,
        );
      }

      setQuestionGenStatus({ state: "done", question: title });
      chatbot.setQuestion(full, title);
      // Name a new interview after its question, e.g. "URL Shortener".
      const active = canvas.activeCanvas;
      if (active && active.name.startsWith(NEW_INTERVIEW_PREFIX) && title.trim()) {
        await renameCanvas(active.id, title.trim());
        await canvas.refreshCanvases();
      }
      setQuestionDialogOpen(false);
      setTimeout(() => setQuestionGenStatus({ state: "idle" }), 2000);
    } catch (e) {
      setQuestionGenStatus({
        state: "error",
        error: e instanceof Error ? e.message : "Failed to generate question",
      });
    }
  }

  const handleExcalidrawApi = useCallback((api: ExcalidrawApi) => {
    excalidrawApiRef.current = api;
  }, []);

  const getExcalidrawApi = useCallback(() => excalidrawApiRef.current, []);
  // What Hobbs is waiting for an answer to; the box he names in it is outlined.
  const { messages } = chatbot.chatbotState;
  const asked = useMemo(
    () => (settings.enableChatbot && recording.isRecording ? openQuestion(messages) : undefined),
    [settings.enableChatbot, recording.isRecording, messages],
  );

  // A question picked on the Problems page: write it on the canvas and give it to the interviewer.
  const pendingQuestionRef = useRef(takePendingQuestion());
  const [questionPending, setQuestionPending] = useState(Boolean(pendingQuestionRef.current));
  useEffect(() => {
    if (!pendingQuestionRef.current) return undefined;
    const timer = window.setInterval(() => {
      const q = pendingQuestionRef.current;
      const api = excalidrawApiRef.current;
      if (!q) return window.clearInterval(timer);
      if (!api || !canvas.activeCanvasId) return;
      pendingQuestionRef.current = null;
      window.clearInterval(timer);
      // Give the blank canvas a moment to finish loading so it doesn't replace the text.
      window.setTimeout(async () => {
        const textElement = await createTextElement({ text: q.full, x: 100, y: 90, fontSize: 28, theme: canvas.activeTheme });
        api.updateScene({ elements: [...api.getSceneElements(), textElement] });
        chatbot.setQuestion(q.full, q.title);
        setQuestionPending(false);
      }, 600);
    }, 200);
    const stop = window.setTimeout(() => {
      window.clearInterval(timer);
      setQuestionPending(false);
    }, 15_000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas.activeCanvasId]);

  const handleExcalidrawChange = useCallback(
    (elements: unknown, appState: unknown, files: unknown) =>
      handleSceneChange(
        elements as readonly ExcalidrawElementData[],
        appState as Record<string, unknown>,
        files as Record<string, unknown>,
      ),
    [handleSceneChange],
  );

  // Excalidraw notes where it is on the page when it appears and not when it's moved, so it has to
  // wait for "Loading..." to go. Otherwise shapes land a whole canvas above the pointer.
  const showCanvas = !canvas.loading && canvas.activeCanvasId && canvas.initialData;

  return (
      <div className="app-shell" data-kind="system-design">
        <header className="top-bar">
          <div className="brand">
            <Button
              type="button"
              className="collapse-button"
              variant="outline"
              size="icon"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen aria-hidden="true" size={16} />
              ) : (
                <PanelLeftClose aria-hidden="true" size={16} />
              )}
            </Button>
            {onGoHome ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => void leaving.goHome()}
                disabled={recording.isRecording}
                aria-label="Home"
                title={recording.isRecording ? "Stop the recording to go back home" : "Home"}
              >
                <Home aria-hidden="true" size={16} />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onOpenSettings}
              aria-label="Settings"
            >
              <Settings aria-hidden="true" size={16} />
            </Button>
            <KindIcon kind="system-design" />
            <div>
              <div className="title-line">
                <h1>{settings.appName || "Solve Out Loud"}</h1>
              </div>
              <p>
                {canvas.activeCanvas?.name ?? "No canvas selected"}
                {level ? ` · ${targetLevelLabels[level]}` : ""}
              </p>
            </div>
          </div>
        <Toolbar
          isRecording={recording.isRecording}
          isPaused={recording.isPaused}
          durationMs={recording.durationMs}
          limitMs={recording.interview ? interviewLimitMs(recording.interview) : undefined}
          extensions={recording.interview?.extensions ?? 0}
          maxExtensions={MAX_EXTENSIONS}
          onExtend={handleExtendTime}
          theme={canvas.activeTheme}
          hasRecording={Boolean(recording.lastSession)}
          onThemeChange={handleThemeChange}
          onStart={() => {
            if (canvas.activeCanvas) {
              interviewer.start();
              setSidebarCollapsed(true);
              void recording.startRecording(canvas.activeCanvas.id, canvas.activeCanvas.name, canvas.sceneRef.current);
            }
          }}
          startDisabled={questionPending || canvas.loading}
          onPause={recording.pauseRecording}
          onResume={recording.resumeRecording}
          onStop={() => void recording.stopRecording(canvas.sceneRef.current)}
          onJudge={() => void handleJudge()}
          judgeStatus={recording.judgeStatus}
          enableJudge={settings.enableJudge}
          onGenerateQuestion={() => {
            setQuestionGenStatus({ state: "idle" });
            setQuestionDialogOpen(true);
          }}
          questionGenStatus={questionGenStatus}
          enableQuestionGen={settings.enableQuestionGen}
        />
      </header>

      <main className={`workspace ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <Sidebar
          canvases={canvas.canvases}
          activeCanvasId={canvas.activeCanvasId}
          isRecording={recording.isRecording}
          recordings={recordings}
          onCreateCanvas={() => canvas.setNameDialog({ mode: "create" })}
          onRenameCanvas={(c) => canvas.setNameDialog({ mode: "rename", canvas: c })}
          onDeleteCanvas={(c) => void canvas.handleDeleteCanvas(c)}
          onSelectCanvas={canvas.requestCanvasSwitch}
          onOpenRecording={(recordingSummary) => void handleOpenRecording(recordingSummary)}
        />

        <div className="interview-column">
          <section className="canvas-host">
            {canvas.loading ? <div className="center-state">Loading...</div> : null}
            {!canvas.loading && !showCanvas ? (
              <div className="center-state">Create a canvas to start drawing.</div>
            ) : null}
            {showCanvas ? (
              <Excalidraw
                key={canvas.activeCanvasId}
                initialData={canvas.initialData as never}
                theme={canvas.activeTheme}
                excalidrawAPI={handleExcalidrawApi}
                onChange={handleExcalidrawChange}
              />
            ) : null}
            {showCanvas && asked ? <BoxOutlines getCanvas={getExcalidrawApi} question={asked} /> : null}

            {settings.enableChatbot && chatbot.chatbotState.conversationOn && chatbot.chatbotState.conversationPhase ? (
              <VoiceStateIndicator
                phase={chatbot.chatbotState.conversationPhase}
                muted={Boolean(chatbot.chatbotState.conversationMuted)}
                getLevel={chatbot.getConversationLevel}
                onToggleMute={chatbot.toggleConversationMute}
                onEnd={chatbot.stopConversation}
                interviewerName={settings.interviewerName || "Hobbs"}
              />
            ) : null}


            {settings.enableChatbot && (
              <ChatbotPanel
                state={chatbot.chatbotState}
                running={recording.isRecording}
                paused={recording.isPaused}
                onSend={(text) => void chatbot.handleSend(text, "text")}
                onStartListening={chatbot.handleStartListening}
                onStopListening={() => void chatbot.handleStopListening()}
                onToggle={chatbot.toggleOpen}
                onClear={chatbot.clearMessages}
                speakReplies={isSpeechSupported() ? settings.speakReplies : undefined}
                onToggleSpeak={() => updateSettings({ speakReplies: !settings.speakReplies })}
                conversationOn={Boolean(chatbot.chatbotState.conversationOn)}
                onToggleConversation={chatbot.toggleConversation}
                interviewerName={settings.interviewerName || "Hobbs"}
              />
            )}
          </section>
          {settings.enableChatbot ? (
            <CaptionBar
              state={chatbot.chatbotState}
              running={recording.isRecording}
              onTalk={chatbot.toggleConversation}
              onToggle={chatbot.toggleOpen}
              interviewerName={settings.interviewerName || "Hobbs"}
            />
          ) : null}
        </div>
      </main>

      {canvas.nameDialog?.mode === "create" ? (
        <NameDialog
          title="Create Canvas"
          actionLabel="Create"
          onCancel={canvas.nameDialog.forced ? undefined : () => canvas.setNameDialog(undefined)}
          onSubmit={(name) => void canvas.handleCreateCanvas(name)}
        />
      ) : null}

      {canvas.nameDialog?.mode === "rename" ? (
        <NameDialog
          title="Rename Canvas"
          actionLabel="Save"
          initialName={canvas.nameDialog.canvas.name}
          onCancel={() => canvas.setNameDialog(undefined)}
          onSubmit={(name) => void canvas.handleRenameCanvas(name)}
        />
      ) : null}

      {recording.unfinishedDraft && !recording.isRecording && canvas.activeCanvasId === recording.unfinishedDraft.canvasId ? (
        <UnfinishedRecordingDialog
          draft={recording.unfinishedDraft}
          onResume={() => {
            interviewer.resume();
            setSidebarCollapsed(true);
            void recording.resumeUnfinishedRecording(canvas.sceneRef.current);
          }}
          onSave={() => void recording.finishUnfinishedRecording(canvas.sceneRef.current)}
          onDiscard={() => void recording.discardUnfinishedRecording()}
        />
      ) : null}

      {leaving.asking ? (
        <ConfirmDialog
          title="Leave this interview?"
          message="If you leave, your interview is saved and its clock stops. To carry on where you left off, open it again from Past interviews."
          confirmLabel="Leave"
          cancelLabel="Stay"
          onCancel={leaving.stay}
          onConfirm={leaving.leave}
        />
      ) : null}

      {canvas.pendingSwitch ? (
        <ConfirmDialog
          title="Switch Canvas?"
          message={
            recording.isRecording
              ? "Switching canvases will stop and save the active recording before loading the next canvas."
              : "Switching canvases will save the current canvas before loading the next one."
          }
          confirmLabel="Switch"
          onCancel={() => canvas.setPendingSwitch(undefined)}
          onConfirm={() => void canvas.confirmSwitch()}
        />
      ) : null}

      {selectedRecording ? (
        <RecordingDetail
          session={selectedRecording}
          onClose={() => setSelectedRecording(undefined)}
          onDeleted={(deletedSession) => {
            setSelectedRecording(undefined);
            recording.setLastSession((current) =>
              current?.sessionId === deletedSession.sessionId ? undefined : current,
            );
            setRecordings((current) =>
              current.filter((r) => r.sessionId !== deletedSession.sessionId),
            );
            void refreshRecordings();
          }}
          onJudge={(session) => {
            recording.setLastSession(session);
            // Judge the recording that's open, not whichever one was last before this click.
            void recording.runJudgeEvaluation(session);
          }}
          onViewReport={() => recording.setShowJudgeReport(true)}
          onRetryTranscription={(session) => recording.retryTranscription(session)}
          judgeReport={recording.judgeReport}
          judgeStatus={recording.judgeStatus}
          enableJudge={settings.enableJudge}
          transcriptionStatus={recording.transcriptionStatus}
        />
      ) : null}

        <QuestionDialog
          open={questionDialogOpen}
          onOpenChange={setQuestionDialogOpen}
          isGenerating={questionGenStatus.state === "generating"}
          error={questionGenStatus.state === "error" ? questionGenStatus.error : undefined}
          onGenerate={handleConfirmGenerate}
        />

        {recording.showJudgeReport && recording.judgeReport && selectedRecording && (
          <JudgeReportDialog
            report={recording.judgeReport}
            canvasName={selectedRecording.canvasName}
            durationMs={selectedRecording.durationMs}
            question={selectedRecording.question}
            onClose={() => recording.setShowJudgeReport(false)}
          />
        )}
      </div>
  );
}
