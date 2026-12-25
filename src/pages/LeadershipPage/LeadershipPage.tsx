import { Headphones, Home, Loader2, MessageCircle, PanelLeftClose, PanelLeftOpen, Scale, Settings } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useSettings } from "../../app/providers/SettingsProvider";
import { useToast } from "../../app/providers/ToastProvider";
import type { ChatbotState } from "../../entities/chatbot";
import { themeOf } from "../../entities/leadership";
import type { JudgeReport } from "../../entities/recording";
import { EXTENSION_MINUTES, MAX_EXTENSIONS, interviewLimitMs } from "../../entities/recording/model/types";
import type { PersonalityPick } from "../../entities/personality";
import type { TargetLevel } from "../../entities/settings/model/types";
import { leadershipOpening, type InterviewTiming } from "../../features/chatbot";
import { JudgeReportDialog } from "../../features/judge";
import { NotesPane, StrongStory, keepToldStories, roundMinutes } from "../../features/leadership";
import { RecordingDetail, listRecordings, loadRecording } from "../../features/recorder";
import type { RecordingSession, RecordingSummary } from "../../features/recorder";
import { useCanvasProcess } from "../../processes/canvas";
import { useChatbotProcess } from "../../processes/chatbot";
import { LEADERSHIP_PACING, useErrorToasts, useInterviewClock, useInterviewer, useKeepAiLoaded, useLeaveInterview, useScorecards } from "../../processes/interview";
import { useRecordingProcess } from "../../processes/recording";
import { ConfirmDialog } from "../../shared/components/ConfirmDialog";
import { NameDialog } from "../../shared/components/NameDialog";
import { Button } from "../../shared/components/ui/button";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import { isSpeechSupported } from "../../shared/lib/audio/speech";
import type { BackHandler } from "../../shared/lib/backButton";
import { KindIcon } from "../../widgets/KindIcon";
import { ChatbotPanel } from "../../widgets/ChatbotPanel";
import { Sidebar } from "../../widgets/Sidebar";
import { Toolbar } from "../../widgets/Toolbar";
import { UnfinishedRecordingDialog } from "../../widgets/UnfinishedRecordingDialog";
import { VoiceStateIndicator } from "../../widgets/VoiceStateIndicator";

const SIDEBAR_KEY = "solve-out-loud.leadership.sidebarOpen";

type LeadershipPageProps = {
  /** Back to the home page. */
  onGoHome: () => void;
  /** Opens Settings over this page, which stays as it is. */
  onOpenSettings: () => void;
  /** What the browser's Back button does here. */
  backRef: MutableRefObject<BackHandler | undefined>;
};

/** A leadership round: nothing to draw or write, only Hobbs, you and a few notes. */
export function LeadershipPage({ onGoHome, onOpenSettings, backRef }: LeadershipPageProps) {
  const { settings, updateSettings } = useSettings();
  const { addToast } = useToast();
  useErrorToasts();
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
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "true");

  const refreshRecordings = useCallback(async (canvasId?: string) => {
    const id = canvasId ?? session.activeCanvasIdRef.current;
    const next = id ? await listRecordings(id) : [];
    setRecordings(next);
    return next;
  }, []);

  const sessionNameRef = useRef<string>();
  const levelRef = useRef<TargetLevel>();
  const personalityRef = useRef<PersonalityPick>();
  const saveScorecard = useScorecards(chatbotStateRef, sessionNameRef);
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
    onSessionJudged: (judged: RecordingSession, report: JudgeReport) => {
      saveScorecard(judged, report);
      const told = report.stories ?? [];
      if (!told.length) return;
      void keepToldStories(told, judged.sessionId, judged.endedAt).then(() =>
        addToast({ title: "Added to your story bank", message: told.map((s) => s.title).join(", "), variant: "info" }),
      );
    },
    chatbotStateRef,
    refreshRecordings,
    setSelectedRecording,
  });

  // A round is saved like a canvas, with its questions and your notes in place of the drawing.
  const session = useCanvasProcess({ kind: "leadership", isRecording: recording.isRecording, stopRecording: recording.stopRecording });
  const sessionId = session.activeCanvasId;
  sessionNameRef.current = session.activeCanvas?.name;
  const level = session.activeCanvas?.level;
  levelRef.current = level;
  personalityRef.current = session.activeCanvas?.personality;
  /** Who Hobbs is in the interview that's running. */
  const personality = recording.interview?.personality;
  const interviewSettings = useMemo(() => (level ? { ...settings, targetLevel: level } : settings), [settings, level]);
  const round = session.initialData?.leadership;
  const questions = round?.questions;
  const theme = questions?.length === 1 ? themeOf(questions[0].theme) : undefined;
  const interviewerName = settings.interviewerName || "Hobbs";

  const getTiming = useCallback((): InterviewTiming | undefined => {
    if (!recording.isRecording || !recording.interview) return undefined;
    return {
      elapsedMs: recording.getActiveDurationMs(),
      limitMs: interviewLimitMs(recording.interview),
      extensions: recording.interview.extensions,
      maxExtensions: MAX_EXTENSIONS,
    };
  }, [recording]);

  const chatbot = useChatbotProcess({
    settings: interviewSettings,
    chatbotStateRef,
    startedAtMs: recording.startedAtMs,
    getTiming,
    questions,
    personality,
    paused: recording.isPaused,
    canvasId: sessionId,
    onRecordCustomEvent: (action, summary) => {
      if (recording.isRecording) recording.recordCustomEvent(action, summary);
    },
  });

  useInterviewClock({ recording, chatbot, chatbotStateRef, pacing: LEADERSHIP_PACING });

  useKeepAiLoaded(recording.isRecording || Boolean(chatbot.chatbotState.conversationOn));

  const interviewer = useInterviewer({
    recording,
    chatbot,
    enabled: settings.enableChatbot,
    welcome: () => leadershipOpening(interviewerName, questions ?? [], personality),
  });

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, String(sidebarOpen));
  }, [sidebarOpen]);

  useEffect(() => {
    document.documentElement.dataset.theme = session.activeTheme;
  }, [session.activeTheme]);

  const { checkForUnfinishedRecording } = recording;
  useEffect(() => {
    if (!sessionId || session.loading) return;
    void refreshRecordings(sessionId);
    // After a refresh, crash or closed tab, offer to continue an unfinished recording.
    void checkForUnfinishedRecording(sessionId);
  }, [sessionId, session.loading, refreshRecordings, checkForUnfinishedRecording]);

  const leaving = useLeaveInterview({
    recording,
    putAway: async () => {
      chatbot.stopConversation();
      await session.flushSave();
    },
    onGoHome,
    backRef,
  });

  // Nothing left to show, e.g. after deleting the last round.
  useEffect(() => {
    if (session.nameDialog?.mode === "create") onGoHome();
  }, [session.nameDialog, onGoHome]);

  async function handleStart() {
    if (!session.activeCanvas || !questions) return;
    interviewer.start();
    setSidebarOpen(false);
    await recording.startRecording(session.activeCanvas.id, session.activeCanvas.name, session.sceneRef.current);
    recording.updateInterview({ leadership: questions, baseMinutes: roundMinutes(questions, settings.interviewMinutes) });
  }

  function handleExtendTime() {
    const before = recording.interview;
    if (!before || !recording.extendTime()) return;
    const total = before.baseMinutes + (before.extensions + 1) * EXTENSION_MINUTES;
    chatbot.addInterviewerMessage(`Sure, let's take another ${EXTENSION_MINUTES} minutes. That gives us ${total} minutes in total.`, null);
  }

  async function handleOpenRecording(summary: RecordingSummary) {
    setSelectedRecording(await loadRecording(summary.canvasId, summary.sessionId));
    const report = await window.recordingAPI.loadJudge(summary.canvasId, summary.sessionId);
    recording.setJudgeReport(report ?? undefined);
  }

  const { messages, isThinking, conversationOn, conversationPhase, conversationMuted, error } = chatbot.chatbotState;
  const lastSaid = [...messages].reverse().find((m) => m.role === "assistant")?.text;
  const judging = recording.judgeStatus.state === "running" ? recording.judgeStatus.step ?? "Scoring" : undefined;

  return (
    <div className="app-shell" data-kind="leadership">
      <header className="top-bar">
        <div className="brand">
          <Button
            type="button"
            className="collapse-button"
            variant="outline"
            size="icon"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            title="Your leadership rounds and recordings"
          >
            {sidebarOpen ? <PanelLeftClose aria-hidden="true" size={16} /> : <PanelLeftOpen aria-hidden="true" size={16} />}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void leaving.goHome()}
            disabled={recording.isRecording}
            aria-label="Home"
            title={recording.isRecording ? "Stop the interview to go back home" : "Home"}
          >
            <Home aria-hidden="true" size={16} />
          </Button>
          <Button type="button" variant="outline" size="icon" onClick={onOpenSettings} aria-label="Settings">
            <Settings aria-hidden="true" size={16} />
          </Button>
          <KindIcon kind="leadership" />
          <div>
            <div className="title-line">
              <h1>{settings.appName || "Solve Out Loud"}</h1>
            </div>
            <p>{session.activeCanvas?.name ?? "Leadership round"}</p>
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
          theme={session.activeTheme}
          hasRecording={Boolean(recording.lastSession)}
          onThemeChange={session.handleThemeChange}
          onStart={() => void handleStart()}
          startDisabled={!questions}
          onPause={recording.pauseRecording}
          onResume={recording.resumeRecording}
          onStop={() => void recording.stopRecording(session.sceneRef.current)}
          onJudge={() => recording.lastSession && void recording.runJudgeEvaluation(recording.lastSession)}
          judgeStatus={recording.judgeStatus}
          enableJudge={settings.enableJudge}
        />
      </header>

      <main className={`workspace ${sidebarOpen ? "" : "sidebar-collapsed"}`}>
        <Sidebar
          title="Leadership rounds"
          newLabel="New leadership round"
          canvases={session.canvases}
          activeCanvasId={sessionId}
          isRecording={recording.isRecording}
          recordings={recordings}
          onCreateCanvas={() => void leaving.goHome()}
          onRenameCanvas={(c) => session.setNameDialog({ mode: "rename", canvas: c })}
          onDeleteCanvas={(c) => void session.handleDeleteCanvas(c)}
          onSelectCanvas={session.requestCanvasSwitch}
          onOpenRecording={(r) => void handleOpenRecording(r)}
        />

        <section className={`round-host ${settings.enableChatbot && chatbot.chatbotState.isOpen ? "round-host--chat" : ""}`}>
          {session.loading ? <div className="center-state">Loading...</div> : null}
          {questions && round && sessionId ? (
            <>
              <div className="round-stage">
                {recording.isRecording ? (
                  <>
                    <p className="round-speaker">{interviewerName}</p>
                    <p className="round-line" aria-live="polite">
                      {isThinking ? <span className="round-thinking">…</span> : lastSaid}
                    </p>
                    {error && !chatbot.chatbotState.isOpen ? <p className="home-error">{error}</p> : null}
                    <div className="round-controls">
                      {conversationOn && conversationPhase ? (
                        <VoiceStateIndicator
                          phase={conversationPhase}
                          muted={Boolean(conversationMuted)}
                          getLevel={chatbot.getConversationLevel}
                          onToggleMute={chatbot.toggleConversationMute}
                          onEnd={chatbot.stopConversation}
                          interviewerName={interviewerName}
                        />
                      ) : (
                        <Button type="button" className="round-button" onClick={chatbot.toggleConversation}>
                          <Headphones aria-hidden="true" size={17} /> Talk
                        </Button>
                      )}
                      {chatbot.chatbotState.isOpen ? null : (
                        <Button type="button" variant="ghost" onClick={chatbot.toggleOpen}>
                          <MessageCircle aria-hidden="true" size={15} /> Transcript
                        </Button>
                      )}
                    </div>
                  </>
                ) : recording.lastSession ? (
                  <>
                    <h2>That&apos;s the round</h2>
                    <p>The judge picks out your stories, says which would hold up and what to fix, and adds them to your story bank.</p>
                    {recording.judgeStatus.state === "error" ? <p className="home-error">{recording.judgeStatus.error}</p> : null}
                    {settings.enableJudge ? (
                      <Button
                        type="button"
                        className="round-button"
                        disabled={Boolean(judging)}
                        onClick={() => recording.lastSession && void recording.runJudgeEvaluation(recording.lastSession)}
                      >
                        {judging ? <Loader2 aria-hidden="true" size={17} className="judge-button-running" /> : <Scale aria-hidden="true" size={17} />}
                        {judging ?? "Score my stories"}
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <>
                    <h2>{theme?.title ?? "Surprise round"}</h2>
                    <p>
                      {theme ? theme.about : `${questions.length} questions on different themes. ${interviewerName} picks.`}.{" "}
                      {roundMinutes(questions, settings.interviewMinutes)} minutes.
                    </p>
                    <div className="round-before">
                      {theme ? (
                        <>
                          <h3>A strong answer</h3>
                          <StrongStory theme={theme} />
                        </>
                      ) : null}
                      <h3>{theme ? "And like any strong story, it has" : "What a strong story has"}</h3>
                      <StrongStory />
                    </div>
                    <p>When you&apos;re ready, press Start interview at the top. {interviewerName} speaks first.</p>
                    <p className="home-hint">
                      {LOCAL_AI
                        ? "The recording, your notes and your stories stay on this computer. Your AI tool gets the text of what you say, so leave out real names."
                        : "The recording, your notes and your stories stay in this browser. The AI services you set up get what you say, so leave out real names."}
                    </p>
                  </>
                )}
              </div>
              <NotesPane key={sessionId} initial={round.notes} onChange={session.handleNotesChange} />
            </>
          ) : null}

          {settings.enableChatbot && recording.isRecording ? (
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
              conversationOn={Boolean(conversationOn)}
              onToggleConversation={chatbot.toggleConversation}
              interviewerName={interviewerName}
              placeholder="Type your answer..."
            />
          ) : null}
        </section>
      </main>

      {session.nameDialog?.mode === "rename" ? (
        <NameDialog
          title="Rename round"
          actionLabel="Save"
          initialName={session.nameDialog.canvas.name}
          onCancel={() => session.setNameDialog(undefined)}
          onSubmit={(name) => void session.handleRenameCanvas(name)}
        />
      ) : null}

      {recording.unfinishedDraft && !recording.isRecording && sessionId === recording.unfinishedDraft.canvasId ? (
        <UnfinishedRecordingDialog
          draft={recording.unfinishedDraft}
          onResume={() => {
            interviewer.resume();
            setSidebarOpen(false);
            void recording.resumeUnfinishedRecording(session.sceneRef.current);
          }}
          onSave={() => void recording.finishUnfinishedRecording(session.sceneRef.current)}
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

      {session.pendingSwitch ? (
        <ConfirmDialog
          title="Open another round?"
          message={recording.isRecording ? "This stops and saves the interview you're in." : "Your notes here are saved first."}
          confirmLabel="Open"
          onCancel={() => session.setPendingSwitch(undefined)}
          onConfirm={() => void session.confirmSwitch()}
        />
      ) : null}

      {selectedRecording ? (
        <RecordingDetail
          session={selectedRecording}
          onClose={() => setSelectedRecording(undefined)}
          onDeleted={(deleted) => {
            setSelectedRecording(undefined);
            recording.setLastSession((current) => (current?.sessionId === deleted.sessionId ? undefined : current));
            void refreshRecordings();
          }}
          onJudge={(s) => {
            recording.setLastSession(s);
            void recording.runJudgeEvaluation(s);
          }}
          onViewReport={() => recording.setShowJudgeReport(true)}
          onRetryTranscription={(s) => recording.retryTranscription(s)}
          judgeReport={recording.judgeReport}
          judgeStatus={recording.judgeStatus}
          enableJudge={settings.enableJudge}
          transcriptionStatus={recording.transcriptionStatus}
        />
      ) : null}

      {recording.showJudgeReport && recording.judgeReport && (selectedRecording ?? recording.lastSession) ? (
        <JudgeReportDialog
          report={recording.judgeReport}
          canvasName={(selectedRecording ?? recording.lastSession)!.canvasName}
          durationMs={(selectedRecording ?? recording.lastSession)!.durationMs}
          question={(selectedRecording ?? recording.lastSession)!.question}
          onClose={() => recording.setShowJudgeReport(false)}
        />
      ) : null}
    </div>
  );
}
