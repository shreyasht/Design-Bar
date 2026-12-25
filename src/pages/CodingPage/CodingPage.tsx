import { FlaskConical, Home, PanelLeftClose, PanelLeftOpen, Play, RotateCcw, Settings, Square, Terminal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useSettings } from "../../app/providers/SettingsProvider";
import type { ChatbotState } from "../../entities/chatbot";
import { allPassed, markPartnerLines, partnerForInterviewer, runForInterviewer, runSummary, type CodeKind, type CodeRun, type CodingTest } from "../../entities/coding";
import { EXTENSION_MINUTES, MAX_EXTENSIONS, interviewLimitMs } from "../../entities/recording/model/types";
import { askForCodeNudge, askForDesignNudge, generateFollowUp, lowLevelOpening, openingLine, type InterviewTiming } from "../../features/chatbot";
import {
  CodeEditor,
  ProblemPanel,
  ResultsPanel,
  changeIsDue,
  changeText,
  fetchRunInfo,
  followUpIsDue,
  problemOf,
  readOwnTest,
  runTests,
  starterCode,
  toRecord,
  withChange,
  type ChangeCode,
  type RunInfo,
} from "../../features/coding";
import { JudgeReportDialog } from "../../features/judge";
import { PartnerPanel } from "../../features/partner";
import { RecordingDetail, listRecordings, loadRecording } from "../../features/recorder";
import type { RecordingSession, RecordingSummary } from "../../features/recorder";
import { useCanvasProcess } from "../../processes/canvas";
import { useCanvasNudge, useChatbotProcess } from "../../processes/chatbot";
import { CODING_PACING, LOW_LEVEL_PACING, useErrorToasts, useInterviewClock, useInterviewer, useKeepAiLoaded, useLeaveInterview, useScorecards } from "../../processes/interview";
import { usePartner } from "../../processes/partner";
import { useRecordingProcess } from "../../processes/recording";
import { ConfirmDialog } from "../../shared/components/ConfirmDialog";
import { NameDialog } from "../../shared/components/NameDialog";
import { Button } from "../../shared/components/ui/button";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import type { PersonalityPick } from "../../entities/personality";
import type { TargetLevel } from "../../entities/settings/model/types";
import { isSpeechSupported } from "../../shared/lib/audio/speech";
import type { BackHandler } from "../../shared/lib/backButton";
import { KindIcon } from "../../widgets/KindIcon";
import { CaptionBar, ChatbotPanel } from "../../widgets/ChatbotPanel";
import { Sidebar } from "../../widgets/Sidebar";
import { Toolbar } from "../../widgets/Toolbar";
import { UnfinishedRecordingDialog } from "../../widgets/UnfinishedRecordingDialog";
import { VoiceStateIndicator } from "../../widgets/VoiceStateIndicator";

const SIDEBAR_KEY = "solve-out-loud.coding.sidebarOpen";

/** What's worded differently in the two interviews where you write code. */
const WORDS = {
  coding: {
    list: "Coding interviews",
    create: "New coding interview",
    past: "Your coding interviews and recordings",
    fallback: "Coding interview",
    chatHint: "Say how you understand the question, or ask about anything that's unclear, like in a real interview.",
  },
  "low-level-design": {
    list: "Low-level design interviews",
    create: "New low-level design interview",
    past: "Your low-level design interviews and recordings",
    fallback: "Low-level design interview",
    chatHint: "Ask what's in scope, then say which classes you'd have and what each is in charge of.",
  },
};

type CodingPageProps = {
  kind: CodeKind;
  /** Back to the home page. */
  onGoHome: () => void;
  /** Opens Settings over this page, which stays as it is. */
  onOpenSettings: () => void;
  /** What the browser's Back button does here. */
  backRef: MutableRefObject<BackHandler | undefined>;
};

/**
 * The page for interviews where you write code: coding, and low-level design, where you design the
 * classes yourself and get one change to the requirements partway through.
 */
export function CodingPage({ kind, onGoHome, onOpenSettings, backRef }: CodingPageProps) {
  const lowLevel = kind === "low-level-design";
  const words = WORDS[kind];
  const { settings, updateSettings } = useSettings();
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
    onSessionJudged: useScorecards(chatbotStateRef, sessionNameRef),
    chatbotStateRef,
    refreshRecordings,
    setSelectedRecording,
  });

  // A session is saved like a canvas, with code in place of the drawing.
  const session = useCanvasProcess({ kind, isRecording: recording.isRecording, stopRecording: recording.stopRecording });
  const sessionId = session.activeCanvasId;
  sessionNameRef.current = session.activeCanvas?.name;
  const level = session.activeCanvas?.level;
  levelRef.current = level;
  personalityRef.current = session.activeCanvas?.personality;
  /** Who Hobbs is in the interview that's running. */
  const personality = recording.interview?.personality;
  const interviewSettings = useMemo(() => (level ? { ...settings, targetLevel: level } : settings), [settings, level]);
  const file = session.initialData?.coding;
  /** The change to the requirements has been given. */
  const [changed, setChanged] = useState(false);
  const baseProblem = useMemo(() => problemOf(file), [file]);
  const problem = useMemo(() => (changed && lowLevel ? withChange(baseProblem) : baseProblem), [baseProblem, changed, lowLevel]);
  const [resets, setResets] = useState(0);

  // ---- running the code ----

  const [runInfo, setRunInfo] = useState<RunInfo>();
  const [running, setRunning] = useState<AbortController>();
  const [run, setRun] = useState<CodeRun>();
  const [runError, setRunError] = useState<string>();
  const [ownInput, setOwnInput] = useState<string[]>();
  /** The last run and the code it ran, for Hobbs. */
  const lastRunRef = useRef<{ run: CodeRun; code: string }>();
  /** Interview clock when everything first passed. */
  const solvedAtRef = useRef<number>();
  const lastTypedRef = useRef<number>();
  const language = file?.language ?? "java";
  const tool = runInfo?.languages[language];
  const canRun = settings.enableCodeRunning && Boolean(tool?.ok);

  useEffect(() => {
    void fetchRunInfo().then(setRunInfo);
  }, []);

  useEffect(() => {
    setRun(undefined);
    setRunError(undefined);
    setOwnInput(undefined);
    lastRunRef.current = undefined;
    solvedAtRef.current = undefined;
  }, [sessionId]);

  useEffect(() => setChanged(Boolean(file?.changed)), [file]);

  function showChange(given: boolean) {
    setChanged(given);
    session.handleCodingChange({ changed: given });
    // Results of the tests that no longer count.
    setRun(undefined);
    setRunError(undefined);
  }

  const currentCode = useCallback(() => session.sceneRef.current.coding?.code ?? "", [session.sceneRef]);
  const isUntouched = () => !problem || currentCode().trim() === starterCode(problem).trim();

  /** Runs the tests, or in a design your own main method. */
  async function handleRun(ownMain = false) {
    if (!problem || !canRun || running) return;
    setRunError(undefined);
    let own: CodingTest | undefined;
    try {
      own = ownInput && readOwnTest(problem, ownInput);
    } catch (err) {
      setRunError((err as Error).message);
      return;
    }
    const stop = new AbortController();
    setRunning(stop);
    const code = currentCode();
    try {
      const result = await runTests(ownMain ? { ...problem, call: undefined } : problem, language, code, {
        own,
        signal: stop.signal,
        of: ownMain ? "main" : changed && lowLevel ? "change" : undefined,
      });
      setRun(result);
      lastRunRef.current = { run: result, code };
      if (recording.isRecording) {
        recording.recordRun(result, runSummary(result));
        if (allPassed(result)) solvedAtRef.current ??= recording.getActiveDurationMs();
      }
    } catch (err) {
      setRunError(stop.signal.aborted ? "Stopped." : err instanceof Error ? err.message : "Couldn't run your code.");
    } finally {
      setRunning(undefined);
    }
  }

  /** The editor and the last run, for Hobbs and for the AI partner. */
  const readCode = () => {
    const code = currentCode();
    const last = lastRunRef.current;
    const ran = !canRun
      ? "Code can't be run in this interview, so they can only talk it through."
      : last
        ? `Their last run${last.code === code ? "" : " (the code has changed since)"}: ${runForInterviewer(last.run)}`
        : "They haven't run it yet.";
    return { code, ran };
  };

  // ---- the AI partner (low-level design) ----

  const changeCodeRef = useRef<ChangeCode>();
  /** Set while the partner's code goes in, so the recording knows whose it is. */
  const partnerWritesRef = useRef(false);

  const partnerOn = lowLevel && settings.enableAiPartner;
  const [showPartner, setShowPartner] = useState(false);
  const partner = usePartner({
    settings,
    sessionId,
    saved: file?.partner,
    save: (messages) => session.handleCodingChange({ partner: messages }),
    read: () => {
      const { code, ran } = readCode();
      const change = givenChange();
      return {
        brief: chatbotStateRef.current.interviewQuestionFull,
        code,
        now: [code, ran, change ? `The brief has changed since:\n${change}` : ""].filter(Boolean).join("\n\n"),
      };
    },
    change: (changes, show) => {
      if (!changeCodeRef.current) return false;
      partnerWritesRef.current = show;
      try {
        changeCodeRef.current(changes, show);
      } finally {
        partnerWritesRef.current = false;
      }
      return true;
    },
    record: recording.recordCustomEvent,
  });
  /** What passed between them, for Hobbs. */
  const partnerNotes = () => (partnerOn ? partnerForInterviewer(partner.messagesRef.current) : "");

  /** The problem is folded away, for more room to write. */
  const [folded, setFolded] = useState(false);
  useEffect(() => setFolded(false), [sessionId]);

  // The change stands on top of the brief, so that's what has to be on screen.
  useEffect(() => {
    if (!changed) return;
    setShowPartner(false);
    setFolded(false);
  }, [changed]);

  // ---- Hobbs ----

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

  /** The change to the requirements as text, once it's been given. */
  const givenChange = () => (changed && problem?.change ? changeText(problem.change, problem) : undefined);

  /** The editor and the last run as text, for Hobbs. */
  const readEditor = () => {
    const { code: plain, ran } = readCode();
    const code = partnerOn ? markPartnerLines(plain, partner.messagesRef.current) : plain;
    const change = givenChange();
    const notes = partnerNotes();
    const rest = `${ran}${notes ? `\n\n${notes}` : ""}`;
    if (change) return `${code}\n\n${rest}\n\nYou gave them this change to the requirements. It's on their screen, and the tests now check it:\n${change}`;
    return `${isUntouched() ? "(only the starter code so far)\n" : ""}${code}\n\n${rest}`;
  };

  const chatbot = useChatbotProcess({
    settings: interviewSettings,
    chatbotStateRef,
    startedAtMs: recording.startedAtMs,
    getTiming,
    readCanvas: readEditor,
    kind,
    partner: partnerOn,
    // Waiting for the AI partner counts as being busy, too.
    lastTypedAt: () => (partner.isBusy() ? Date.now() : lastTypedRef.current),
    personality,
    paused: recording.isPaused,
    canvasId: sessionId,
    onRecordCustomEvent: (action, summary) => {
      if (recording.isRecording) recording.recordCustomEvent(action, summary);
    },
  });

  useCanvasNudge({
    settings: interviewSettings,
    sessionKey: recording.startedAtMs,
    running: settings.enableChatbot && recording.isRecording && !recording.isPaused,
    getClock: getTiming,
    readCanvas: () => {
      if (isUntouched()) return "";
      const change = givenChange();
      const notes = partnerNotes();
      return [change ? `(The brief has changed since: ${change})` : "", partnerOn ? markPartnerLines(currentCode(), partner.messagesRef.current) : currentCode(), notes].filter(Boolean).join("\n\n");
    },
    ask: lowLevel ? askForDesignNudge : askForCodeNudge,
    chatbotStateRef,
    canSpeakUp: chatbot.canSpeakUp,
    say: chatbot.nudge,
  });

  useKeepAiLoaded(recording.isRecording);

  useInterviewClock({
    recording,
    chatbot,
    chatbotStateRef,
    pacing: lowLevel ? LOW_LEVEL_PACING : CODING_PACING,
    curveball: {
      enabled: settings.enableCurveballs,
      isDue: ({ elapsedMs, leftMs, meta }) => {
        const clock = { elapsedMs, leftMs, baseMs: meta.baseMinutes * 60_000, solvedAtMs: solvedAtRef.current };
        return (lowLevel ? changeIsDue(clock) : followUpIsDue({ ...clock, canRun })) && !isUntouched() && chatbot.canSpeakUp();
      },
      write: async () => {
        if (lowLevel) showChange(true);
        return (
          problem?.followUp ??
          generateFollowUp(settings.openRouterApiKey, settings.fastModel, chatbotStateRef.current.interviewQuestionFull, currentCode())
        );
      },
    },
  });

  const interviewer = useInterviewer({
    recording,
    chatbot,
    enabled: settings.enableChatbot,
    welcome: () => (lowLevel ? lowLevelOpening : openingLine)(interviewerName, baseProblem?.title ?? "", personality),
  });

  // ---- session ----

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
      running?.abort();
      chatbot.stopConversation();
      await session.flushSave();
    },
    onGoHome,
    backRef,
  });

  // Nothing left to show, e.g. after deleting the last session.
  useEffect(() => {
    if (session.nameDialog?.mode === "create") onGoHome();
  }, [session.nameDialog, onGoHome]);

  function handleStart() {
    const coding = session.sceneRef.current.coding;
    if (!session.activeCanvas || !coding || !baseProblem) return;
    if (changed && lowLevel) {
      if (!window.confirm("Start again from the first requirements? Your code here is put back to the starter code. Interviews you've finished keep theirs.")) return;
      showChange(false);
      handleCodeChange(starterCode(baseProblem));
      setResets((n) => n + 1);
    }
    if (partnerOn) partner.clear();
    solvedAtRef.current = undefined;
    interviewer.start();
    setSidebarOpen(false);
    void recording.startRecording(session.activeCanvas.id, session.activeCanvas.name, session.sceneRef.current, toRecord(baseProblem, session.sceneRef.current.coding ?? coding, canRun, partnerOn));
  }

  function handleExtendTime() {
    const before = recording.interview;
    if (!before || !recording.extendTime()) return;
    const total = before.baseMinutes + (before.extensions + 1) * EXTENSION_MINUTES;
    chatbot.addInterviewerMessage(`Sure, let's take another ${EXTENSION_MINUTES} minutes. That gives us ${total} minutes in total.`, null);
  }

  function handleCodeChange(code: string) {
    lastTypedRef.current = Date.now();
    session.handleCodingChange({ code });
    if (partnerWritesRef.current) recording.recordPartnerCode(code);
    else recording.recordCode(code);
  }

  function handleReset() {
    if (!problem || !window.confirm("Put the starter code back? What you've written here is replaced.")) return;
    handleCodeChange(starterCode(problem));
    setResets((n) => n + 1);
  }

  async function handleOpenRecording(summary: RecordingSummary) {
    setSelectedRecording(await loadRecording(summary.canvasId, summary.sessionId));
    const report = await window.recordingAPI.loadJudge(summary.canvasId, summary.sessionId);
    recording.setJudgeReport(report ?? undefined);
  }

  const chatShown =
    settings.enableChatbot && chatbot.chatbotState.isOpen && (recording.isRecording || chatbot.chatbotState.messages.length > 0);
  const params = problem?.call?.kind === "method" ? problem.call.params : [];

  return (
    <div className="app-shell" data-kind={kind}>
      <header className="top-bar">
        <div className="brand">
          <Button
            type="button"
            className="collapse-button"
            variant="outline"
            size="icon"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            title={words.past}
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
          <KindIcon kind={kind} />
          <div>
            <div className="title-line">
              <h1>{settings.appName || "Solve Out Loud"}</h1>
            </div>
            <p>{session.activeCanvas?.name ?? words.fallback}</p>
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
          onStart={handleStart}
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
          title={words.list}
          newLabel={words.create}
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

        <div className="interview-column">
          <section className={`coding-host ${folded ? "coding-host--folded" : ""} ${chatShown ? "coding-host--chat" : ""}`}>
            {session.loading ? <div className="center-state">Loading...</div> : null}
            {!session.loading && file && !problem ? (
              <div className="center-state">This question isn&apos;t part of this version of the app.</div>
            ) : null}
            {file && problem && sessionId ? (
              <>
                {partnerOn ? (
                  <div className="coding-side">
                    <div className="coding-tabs" role="tablist" aria-label="Brief or AI partner">
                      <button type="button" role="tab" aria-selected={!showPartner} onClick={() => setShowPartner(false)}>
                        Brief
                      </button>
                      <button type="button" role="tab" aria-selected={showPartner} onClick={() => setShowPartner(true)}>
                        AI partner
                      </button>
                    </div>
                    <div className="coding-tab" role="tabpanel" hidden={showPartner}>
                      <ProblemPanel problem={problem} changed={changed} />
                    </div>
                    <div className="coding-tab" role="tabpanel" hidden={!showPartner}>
                      <PartnerPanel
                        key={sessionId}
                        messages={partner.messages}
                        writing={partner.writing}
                        error={partner.error}
                        model={partner.model}
                        interviewerName={interviewerName}
                        onAsk={partner.ask}
                        onStop={partner.stop}
                        onUndo={partner.undo}
                        onTyping={() => (lastTypedRef.current = Date.now())}
                      />
                    </div>
                  </div>
                ) : (
                  <ProblemPanel problem={problem} changed={changed && lowLevel} />
                )}
                <div className="coding-work">
                  <div className="coding-bar">
                    <Button type="button" variant="ghost" size="sm" aria-expanded={!folded} onClick={() => setFolded((now) => !now)}>
                      {folded ? <PanelLeftOpen aria-hidden="true" size={14} /> : <PanelLeftClose aria-hidden="true" size={14} />}
                      {folded ? "Show" : "Hide"} {lowLevel ? "brief" : "problem"}
                    </Button>
                    <span className="coding-language">Java</span>
                    <Button type="button" variant="ghost" size="sm" onClick={handleReset} title="Put the starter code back">
                      <RotateCcw aria-hidden="true" size={13} /> Reset
                    </Button>
                    <span className="coding-spacer" />
                    <button
                      type="button"
                      className={`settings-toggle ${settings.enableCodeRunning ? "settings-toggle--on" : ""}`}
                      aria-pressed={settings.enableCodeRunning}
                      disabled={recording.isRecording}
                      title={
                        recording.isRecording
                          ? "This can't change during the interview"
                          : "Some interviews don't let you run anything. Turn this off to practise that."
                      }
                      onClick={() => updateSettings({ enableCodeRunning: !settings.enableCodeRunning })}
                    >
                      <span className="settings-toggle-dot" />
                      Running code allowed
                    </button>
                    {lowLevel ? (
                      <button
                        type="button"
                        className={`settings-toggle ${settings.enableAiPartner ? "settings-toggle--on" : ""}`}
                        aria-pressed={settings.enableAiPartner}
                        disabled={recording.isRecording}
                        title={
                          recording.isRecording
                            ? "This can't change during the interview"
                            : "Many companies still run this round without AI. Turn this off to practise that."
                        }
                        onClick={() => updateSettings({ enableAiPartner: !settings.enableAiPartner })}
                      >
                        <span className="settings-toggle-dot" />
                        AI partner allowed
                      </button>
                    ) : null}
                    {canRun && params.length > 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-pressed={Boolean(ownInput)}
                        onClick={() =>
                          setOwnInput((now) =>
                            now ? undefined : params.map((_, i) => JSON.stringify((problem.examples[0]?.args as unknown[] | undefined)?.[i] ?? null)),
                          )
                        }
                      >
                        <FlaskConical aria-hidden="true" size={13} /> {ownInput ? "Remove my input" : "Try my own input"}
                      </Button>
                    ) : null}
                    {canRun && lowLevel && !running ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => void handleRun(true)} title="Runs your own main method and shows what it prints">
                        <Terminal aria-hidden="true" size={13} /> Run my main
                      </Button>
                    ) : null}
                    {settings.enableCodeRunning ? (
                      running ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => running.abort()}>
                          <Square aria-hidden="true" size={12} /> Stop
                        </Button>
                      ) : (
                        <Button type="button" size="sm" className="coding-run" disabled={!canRun} onClick={() => void handleRun()} title="Ctrl+Enter, or Cmd+Enter on a Mac">
                          <Play aria-hidden="true" size={13} /> {problem.call ? "Run tests" : "Run"}
                        </Button>
                      )
                    ) : null}
                  </div>
                  <CodeEditor
                    version={`${sessionId}-${resets}`}
                    initialCode={currentCode()}
                    language={file.language}
                    theme={session.activeTheme}
                    onChange={handleCodeChange}
                    onRun={() => void handleRun()}
                    changeRef={changeCodeRef}
                  />
                  <div className="coding-results">
                    {ownInput ? (
                      <div className="own-input">
                        {params.map((p, i) => (
                          <label key={p.name}>
                            {p.name}
                            <input
                              className="ui-input"
                              value={ownInput[i]}
                              spellCheck={false}
                              onChange={(e) => setOwnInput(ownInput.map((v, j) => (j === i ? e.target.value : v)))}
                            />
                          </label>
                        ))}
                      </div>
                    ) : null}
                    {settings.enableCodeRunning && runInfo && !tool?.ok ? (
                      <div className="run-notice">
                        <p>{runInfo.off ? "Running code is turned off in your config file." : tool?.detail}</p>
                        <p>You can still do the whole interview: talk your code through, as many companies ask you to.</p>
                        {runInfo.off ? null : (
                          <Button type="button" variant="outline" size="sm" onClick={() => void fetchRunInfo(true).then(setRunInfo)}>
                            Check again
                          </Button>
                        )}
                      </div>
                    ) : null}
                    {settings.enableCodeRunning && !LOCAL_AI ? (
                      <p className="run-notice">Code runs only when Solve Out Loud runs on your computer (npm run local).</p>
                    ) : null}
                    {runError ? <p className="test-summary test-summary--bad">{runError}</p> : null}
                    {run && settings.enableCodeRunning ? (
                      <ResultsPanel run={run} showHidden={!recording.isRecording} />
                    ) : (
                      <p className="run-hint">
                        {!settings.enableCodeRunning
                          ? "Running is off. Talk your code through with an example, the way you would at a whiteboard."
                          : canRun
                            ? "Test results show up here."
                            : ""}
                      </p>
                    )}
                  </div>
                </div>
              </>
            ) : null}

            {settings.enableChatbot && chatbot.chatbotState.conversationOn && chatbot.chatbotState.conversationPhase ? (
              <VoiceStateIndicator
                phase={chatbot.chatbotState.conversationPhase}
                muted={Boolean(chatbot.chatbotState.conversationMuted)}
                getLevel={chatbot.getConversationLevel}
                onToggleMute={chatbot.toggleConversationMute}
                onEnd={chatbot.stopConversation}
                interviewerName={interviewerName}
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
                interviewerName={interviewerName}
                emptyHint={words.chatHint}
              />
            )}
          </section>
          {settings.enableChatbot ? (
            <CaptionBar
              state={chatbot.chatbotState}
              running={recording.isRecording}
              onTalk={chatbot.toggleConversation}
              onToggle={chatbot.toggleOpen}
              interviewerName={interviewerName}
            />
          ) : null}
        </div>
      </main>

      {session.nameDialog?.mode === "rename" ? (
        <NameDialog
          title="Rename interview"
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
          title="Open another interview?"
          message={
            recording.isRecording
              ? "This stops and saves the interview you're in."
              : "Your code here is saved first."
          }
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
