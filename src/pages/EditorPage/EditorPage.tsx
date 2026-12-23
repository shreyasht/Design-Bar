import { Excalidraw } from "@excalidraw/excalidraw";
import { Home, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { renameCanvas } from "../../features/canvas/api/CanvasStore";
import { NEW_INTERVIEW_PREFIX } from "../HomePage";
import { createTextElement } from "../../features/canvas";
import { generateQuestion, takePendingQuestion } from "../../features/questions";
import type { QuestionGenStatus } from "../../features/questions";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatbotPanel } from "../../widgets/ChatbotPanel";
import { ConfirmDialog } from "../../shared/components/ConfirmDialog";
import { JudgeReportDialog } from "../../features/judge";
import { NameDialog } from "../../shared/components/NameDialog";
import { QuestionDialog } from "../../features/questions";
import { RecordingDetail } from "../../features/recorder";
import { SettingsDialog } from "../../features/settings";
import { Sidebar } from "../../widgets/Sidebar";
import { Toolbar } from "../../widgets/Toolbar";
import { Button } from "../../shared/components/ui/button";
import {
  listRecordings,
  loadRecording,
} from "../../features/recorder";
import type { RecordingSession, RecordingSummary } from "../../features/recorder";
import { useSettings } from "../../app/providers/SettingsProvider";
import { isSpeechSupported } from "../../shared/lib/audio/speech";
import { UnfinishedRecordingDialog } from "../../widgets/UnfinishedRecordingDialog";
import { VoiceStateIndicator } from "../../widgets/VoiceStateIndicator";
import { generateCurveball, type InterviewTiming } from "../../features/chatbot";
import { EXTENSION_MINUTES, MAX_EXTENSIONS, interviewLimitMs } from "../../entities/recording/model/types";
import { useToast } from "../../app/providers/ToastProvider";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import { saveScorecardToRepo } from "../../features/judge/lib/scorecard";
import type { ChatbotState } from "../../entities/chatbot";
import { useRecordingProcess } from "../../processes/recording";
import { useCanvasProcess } from "../../processes/canvas";
import { useCanvasNudge, useChatbotProcess } from "../../processes/chatbot";
import { buildSceneGraph, sceneGraphText } from "../../shared/lib/canvas/sceneGraph";
import type { ExcalidrawElementData } from "../../shared/types";

type ExcalidrawApi = {
  updateScene: (sceneData: Record<string, unknown>) => void;
  getSceneElements: () => readonly ExcalidrawElementData[];
};

const storageKey = "system-design-ai.sidebarCollapsed";

function initialCollapsed() {
  return localStorage.getItem(storageKey) === "true";
}

type EditorPageProps = {
  /** Back to the home dashboard. */
  onGoHome?: () => void;
};

export function EditorPage({ onGoHome }: EditorPageProps = {}) {
  const { settings, updateSettings } = useSettings();
  const { addToast } = useToast();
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
  const [settingsOpen, setSettingsOpen] = useState(false);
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

  const recording = useRecordingProcess({
    openRouterApiKey: settings.openRouterApiKey,
    smartModel: settings.smartModel,
    targetLevel: settings.targetLevel,
    geminiApiKey: settings.geminiApiKey,
    audioModel: settings.audioModel,
    enableAudioRecording: settings.enableAudioRecording,
    interviewMinutes: settings.interviewMinutes,
    autoJudge: LOCAL_AI && settings.enableJudge && settings.feedbackEnabled,
    onSessionJudged: (session, report) => {
      if (!LOCAL_AI || !settings.feedbackEnabled) return;
      const title =
        chatbotStateRef.current.interviewQuestion.trim() ||
        canvasNameRef.current ||
        session.canvasName ||
        "Interview";
      void saveScorecardToRepo(session, report, title, {
        repoPath: settings.feedbackRepoPath,
        folder: settings.feedbackFolder || "interview-feedback",
        appName: settings.appName || "Design Bar",
      })
        .then((result) => {
          if (result.pushed) {
            addToast({ title: "Scorecard saved", message: "Added to your scorecard repo and pushed.", variant: "info" });
          } else if (result.written) {
            addToast({
              title: "Scorecard saved, not pushed yet",
              message: "It's committed in your scorecard repo; the app will try pushing again in a few minutes.",
              variant: "warning",
            });
          } else {
            addToast({ title: "Couldn't save the scorecard", message: result.error ?? "Unknown error", variant: "error" });
          }
        })
        .catch(() => addToast({ title: "Couldn't save the scorecard", message: "The local server didn't answer.", variant: "error" }));
    },
    chatbotStateRef,
    refreshRecordings,
    setSelectedRecording,
  });

  const canvas = useCanvasProcess({
    isRecording: recording.isRecording,
    stopRecording: recording.stopRecording,
  });

  const canvasNameRef = useRef<string>();
  canvasNameRef.current = canvas.activeCanvas?.name;

  const getTiming = useCallback((): InterviewTiming | undefined => {
    if (!recording.isRecording || !recording.interview) return undefined;
    return {
      elapsedMs: recording.getActiveDurationMs(),
      limitMs: interviewLimitMs(recording.interview),
      extensions: recording.interview.extensions,
      maxExtensions: MAX_EXTENSIONS,
    };
  }, [recording]);

  /** The canvas as text, for Jarvis. The question itself isn't part of the design, so it's left out. */
  const readCanvas = useCallback(
    () =>
      sceneGraphText(
        buildSceneGraph(canvas.sceneRef.current.elements, { question: chatbotStateRef.current.interviewQuestionFull }),
      ),
    [canvas.sceneRef],
  );

  const chatbot = useChatbotProcess({
    settings,
    chatbotStateRef,
    startedAtMs: recording.startedAtMs,
    getTiming,
    readCanvas,
    canvasId: canvas.activeCanvasId,
    onRecordCustomEvent: (action, summary) => {
      if (recording.isRecording) {
        recording.recordCustomEvent(action, summary);
      }
    },
  });

  useCanvasNudge({
    settings,
    sessionKey: recording.startedAtMs,
    running: settings.enableChatbot && recording.isRecording && !recording.isPaused,
    getClock: getTiming,
    readCanvas,
    chatbotStateRef,
    canSpeakUp: chatbot.canSpeakUp,
    say: chatbot.nudge,
  });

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

  // Interview clock: pacing nudges near the end, and one curveball partway through.
  const curveballPendingRef = useRef(false);
  // The clock ticks every second; read the latest state through a ref so the
  // timer isn't restarted on every render.
  const clockRef = useRef({ recording, chatbot, settings });
  clockRef.current = { recording, chatbot, settings };
  const clockRunning = recording.isRecording && !recording.isPaused && Boolean(recording.interview);
  useEffect(() => {
    if (!clockRunning) return undefined;
    const tick = () => {
      const { recording, chatbot, settings } = clockRef.current;
      const meta = recording.interview;
      if (!meta) return;
      const elapsed = recording.getActiveDurationMs();
      const limit = interviewLimitMs(meta);
      const limitMin = Math.round(limit / 60_000);
      const left = limit - elapsed;
      const checkpoints = [
        {
          key: `ten-left-${limitMin}`,
          due: limitMin >= 20 && left <= 10 * 60_000,
          text: "We've got about ten minutes left. Pick the part of your design you think is riskiest, and let's go deep on that.",
        },
        {
          key: `five-left-${limitMin}`,
          due: limitMin >= 10 && left <= 5 * 60_000,
          text: "About five minutes left. Let's start wrapping up. Where are the bottlenecks, and what would you improve with more time?",
        },
        {
          key: `time-up-${limitMin}`,
          due: left <= 0,
          text:
            meta.extensions < MAX_EXTENSIONS
              ? "We're at time. Take a minute to sum up your design. If you need longer, you can extend the time."
              : "We're at time. Take a minute to sum up your design, and then we'll stop there.",
        },
      ];
      const due = checkpoints.filter((c) => c.due && !meta.nudges.includes(c.key));
      if (due.length > 0) {
        // Only say the latest one, e.g. after resuming close to the end.
        const latest = due[due.length - 1];
        recording.updateInterview({ nudges: [...meta.nudges, ...due.map((c) => c.key)] });
        chatbot.addInterviewerMessage(latest.text, "interviewer_pacing");
        return;
      }
      const curveballAt = meta.baseMinutes * 60_000 * 0.5;
      if (
        settings.enableCurveballs &&
        !meta.curveball &&
        !curveballPendingRef.current &&
        elapsed >= curveballAt &&
        left > 5 * 60_000 &&
        !chatbotStateRef.current.isThinking &&
        !chatbotStateRef.current.isListening
      ) {
        curveballPendingRef.current = true;
        const atMs = elapsed;
        void generateCurveball(
          settings.openRouterApiKey,
          settings.fastModel,
          chatbotStateRef.current.interviewQuestionFull || chatbotStateRef.current.interviewQuestion,
          chatbotStateRef.current.messages,
        )
          .then((text) => {
            recording.updateInterview({ curveball: { atMs, text } });
            chatbot.addInterviewerMessage(text, "interviewer_curveball");
          })
          .finally(() => {
            curveballPendingRef.current = false;
          });
      }
    };
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [clockRunning]);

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

  useEffect(() => {
    function handleError(event: ErrorEvent) {
      event.preventDefault();
      const message = event.message || "An unexpected error occurred";
      addToast({ title: "Error", message, variant: "error" });
    }

    function handleUnhandledRejection(event: PromiseRejectionEvent) {
      event.preventDefault();
      const reason = event.reason;
      const message =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : "An unhandled error occurred";
      addToast({ title: "Error", message, variant: "error" });
    }

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, [addToast]);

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

  async function handleGoHome() {
    if (recording.isRecording) return;
    chatbot.stopConversation();
    await canvas.flushSave();
    onGoHome?.();
  }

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

      const textElement = createTextElement({ text: full, x: 100, y: 60, fontSize: 28, theme: canvas.activeTheme });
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

  // A question picked on the home page: write it on the canvas and give it to the interviewer.
  const pendingQuestionRef = useRef(takePendingQuestion());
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
      window.setTimeout(() => {
        const textElement = createTextElement({ text: q.full, x: 100, y: 60, fontSize: 28, theme: canvas.activeTheme });
        api.updateScene({ elements: [...api.getSceneElements(), textElement] });
        chatbot.setQuestion(q.full, q.title);
      }, 600);
    }, 200);
    const stop = window.setTimeout(() => window.clearInterval(timer), 15_000);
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

  const showCanvas = canvas.activeCanvasId && canvas.initialData;

  return (
      <div className="app-shell">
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
                onClick={() => void handleGoHome()}
                disabled={recording.isRecording}
                aria-label="Home"
                title={recording.isRecording ? "Stop the recording to go back home" : "Home: all your interviews"}
              >
                <Home aria-hidden="true" size={16} />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
            >
              <Settings aria-hidden="true" size={16} />
            </Button>
            <div>
              <div className="title-line">
                <h1>{settings.appName || "Design Bar"}</h1>
              </div>
              <p>{canvas.activeCanvas?.name ?? "No canvas selected"}</p>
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
              void recording.startRecording(canvas.activeCanvas.id, canvas.activeCanvas.name, canvas.sceneRef.current);
            }
          }}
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

          {settings.enableChatbot && chatbot.chatbotState.conversationOn && chatbot.chatbotState.conversationPhase ? (
            <VoiceStateIndicator
              phase={chatbot.chatbotState.conversationPhase}
              muted={Boolean(chatbot.chatbotState.conversationMuted)}
              getLevel={chatbot.getConversationLevel}
              onToggleMute={chatbot.toggleConversationMute}
              onEnd={chatbot.stopConversation}
              interviewerName={settings.interviewerName || "Jarvis"}
              caption={
                !chatbot.chatbotState.isOpen && chatbot.chatbotState.conversationPhase === "speaking"
                  ? [...chatbot.chatbotState.messages].reverse().find((m) => m.role === "assistant")?.text
                  : undefined
              }
            />
          ) : null}


          {settings.enableChatbot && (
            <ChatbotPanel
              state={chatbot.chatbotState}
              onSend={(text) => void chatbot.handleSend(text, "text")}
              onStartListening={chatbot.handleStartListening}
              onStopListening={() => void chatbot.handleStopListening()}
              onToggle={chatbot.toggleOpen}
              onClear={chatbot.clearMessages}
              speakReplies={isSpeechSupported() ? settings.speakReplies : undefined}
              onToggleSpeak={() => updateSettings({ speakReplies: !settings.speakReplies })}
              conversationOn={Boolean(chatbot.chatbotState.conversationOn)}
              onToggleConversation={chatbot.toggleConversation}
              interviewerName={settings.interviewerName || "Jarvis"}
            />
          )}
        </section>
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
          onResume={() => void recording.resumeUnfinishedRecording(canvas.sceneRef.current)}
          onSave={() => void recording.finishUnfinishedRecording(canvas.sceneRef.current)}
          onDiscard={() => void recording.discardUnfinishedRecording()}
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

        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          settings={settings}
          onUpdateSettings={updateSettings}
        />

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
