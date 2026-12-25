import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatbotMessage, ChatbotState } from "../../entities/chatbot";
import type { CodeKind } from "../../entities/coding";
import type { LeadershipQuestion } from "../../entities/leadership";
import type { Personality } from "../../entities/personality";
import type { RecordedAction } from "../../features/recorder";
import {
  NUDGE_RULES,
  REASK_INSTRUCTION,
  VoiceTurn,
  isTyping,
  askChatbot,
  asksForThinkingTime,
  checkInLine,
  joinAnswer,
  shouldReask,
  takeYourTimeLine,
  type InterviewTiming,
  type PreparedReply,
  type Round,
} from "../../features/chatbot";
import { loadChatDraft, saveChatDraft } from "../../shared/lib/storage/sessionDrafts";
import { VoiceInput } from "../../features/chatbot";
import type { Settings } from "../../features/settings";
import {
  heardText,
  holdSpeech,
  isAudiblySpeaking,
  isNearlyDone,
  isSpeaking,
  pauseSpeaking,
  resumeSpeaking,
  saidSoFar,
  speakText,
  startSpeechStream,
  stopSpeaking,
  stripMarkdown,
} from "../../shared/lib/audio/speech";
import { ConversationListener } from "../../shared/lib/audio/ConversationListener";
import { transcribeAudio } from "../../shared/lib/gemini";
import type { ConversationPhase } from "../../entities/chatbot";
import { normalizeTargetLevel } from "../../entities/settings/model/types";

const defaultChatbotState: ChatbotState = {
  isOpen: false,
  interviewQuestion: "",
  interviewQuestionFull: "",
  messages: [],
  isThinking: false,
  isListening: false,
  isTranscribing: false,
  voiceTranscript: "",
};

type ChatbotProcessOptions = {
  settings: Settings;
  chatbotStateRef: React.MutableRefObject<ChatbotState>;
  startedAtMs?: number;
  /** Current interview clock, when a recording is running. */
  getTiming?: () => InterviewTiming | undefined;
  /** What's on the canvas, as text, so the interviewer can follow the drawing; the code in a coding interview. */
  readCanvas?: () => string;
  /** Set in interviews where you write code; decides how Hobbs behaves. */
  kind?: CodeKind;
  /** Low-level design: the candidate works with an AI partner. */
  partner?: boolean;
  /** Set in a leadership round: what he asks about. */
  questions?: LeadershipQuestion[];
  /** Who Hobbs is in this interview. */
  personality?: Personality;
  /** When you last typed in the editor (Date.now()). Typing counts as being busy, so he waits. */
  lastTypedAt?: () => number | undefined;
  /** The interview is paused: Hobbs neither talks nor listens until it goes on. */
  paused?: boolean;
  /** The open canvas; the chat is saved and restored per canvas. */
  canvasId?: string;
  onRecordCustomEvent?: (action: RecordedAction, summary: string) => void;
};

export function useChatbotProcess(options: ChatbotProcessOptions) {
  const { settings, chatbotStateRef, startedAtMs, getTiming, readCanvas, kind, partner, questions, personality, lastTypedAt, paused, canvasId, onRecordCustomEvent } = options;
  const level = normalizeTargetLevel(settings.targetLevel);
  const round = useMemo<Round | undefined>(
    () => (questions ? { kind: "leadership", questions } : kind ? { kind, partner } : undefined),
    [kind, partner, questions],
  );
  const [chatbotState, setChatbotState] = useState<ChatbotState>(defaultChatbotState);
  const voiceInputRef = useRef<VoiceInput>();
  const loadedCanvasRef = useRef<string>();

  // Restore this canvas's chat and question when it opens (after a refresh,
  // crash or switching canvases)...
  useEffect(() => {
    if (!canvasId) return;
    let cancelled = false;
    loadedCanvasRef.current = undefined;
    void loadChatDraft(canvasId).then((draft) => {
      if (cancelled) return;
      setChatbotState((prev) => {
        const next: ChatbotState = {
          ...prev,
          messages: draft?.messages ?? [],
          interviewQuestion: draft?.interviewQuestion ?? "",
          interviewQuestionFull: draft?.interviewQuestionFull ?? "",
          isThinking: false,
          error: undefined,
        };
        chatbotStateRef.current = next;
        return next;
      });
      loadedCanvasRef.current = canvasId;
    });
    return () => {
      cancelled = true;
    };
  }, [canvasId, chatbotStateRef]);

  // ...and save it whenever it changes.
  useEffect(() => {
    if (!canvasId || loadedCanvasRef.current !== canvasId) return;
    void saveChatDraft({
      canvasId,
      messages: chatbotState.messages,
      interviewQuestion: chatbotState.interviewQuestion,
      interviewQuestionFull: chatbotState.interviewQuestionFull,
    });
  }, [canvasId, chatbotState.messages, chatbotState.interviewQuestion, chatbotState.interviewQuestionFull]);

  // Stop any spoken reply when the chat goes away, or when spoken replies are turned off.
  useEffect(() => stopSpeaking, []);
  useEffect(() => {
    if (!settings.speakReplies) stopSpeaking();
  }, [settings.speakReplies]);

  const pausedRef = useRef(false);
  pausedRef.current = Boolean(paused);
  useEffect(() => {
    if (!paused) return undefined;
    holdSpeech(true);
    return () => holdSpeech(false);
  }, [paused]);

  const updateChatbotState = useCallback((updater: (prev: ChatbotState) => ChatbotState) => {
    setChatbotState((prev) => {
      const next = updater(prev);
      chatbotStateRef.current = next;
      return next;
    });
  }, [chatbotStateRef]);

  const listenerRef = useRef<ConversationListener>();
  const turnRef = useRef<VoiceTurn>();
  const thinkingRef = useRef<{ since: number; checkedIn: boolean } | null>(null);
  // The reply Hobbs is giving now, so it can be cut short when you talk over it.
  const replyRef = useRef<{ cutOff: () => void; settle: () => void }>();

  /**
   * Start writing (and voicing) a reply without showing or saying anything yet.
   * Hands-free mode does this while you may still go on; see VoiceTurn.
   */
  const prepareReply = useCallback(
    (question: string, source: "text" | "voice"): PreparedReply & { finished: Promise<void> } => {
      const before = chatbotStateRef.current;
      const controller = new AbortController();
      const message = (role: "user" | "assistant", text: string): ChatbotMessage => ({
        role,
        text,
        timestamp: new Date().toISOString(),
        elapsedMs: startedAtMs ? Date.now() - startedAtMs : 0,
        source: role === "user" ? source : "text",
      });
      let sent = false;
      let over = false; // taken back, cut short or failed
      let heard = false;
      let quietAt = 0;
      let userMsg: ChatbotMessage | undefined;
      let replyMsg: ChatbotMessage | undefined;
      let response: string | undefined;
      let failure: string | undefined;

      // The recording gets what was really said, so it's logged once Hobbs has been heard, not before.
      let questionLogged = false;
      let replyLogged = false;
      const logQuestion = () => {
        if (!questionLogged) onRecordCustomEvent?.("candidate_question", `[${source}] ${question}`);
        questionLogged = true;
      };
      const logReply = () => {
        if (!replyMsg || replyLogged) return;
        logQuestion();
        replyLogged = true;
        onRecordCustomEvent?.("interviewer_response", replyMsg.text);
      };

      // Speak the reply as it streams in, starting after the first sentence.
      const speech = settings.speakReplies
        ? startSpeechStream(settings.replyVoice, {
            held: true,
            onFirstSound: () => {
              heard = true;
              logQuestion();
              if (quietAt) console.info(`[turn] ${((Date.now() - quietAt) / 1000).toFixed(1)}s from your last word to the reply`);
            },
            onFinished: () => {
              heard = true;
              logReply();
            },
          })
        : null;

      const showReply = () => {
        if (!sent || over) return;
        if (failure !== undefined) {
          over = true;
          logQuestion();
          updateChatbotState((prev) => ({ ...prev, isThinking: false, error: failure }));
        } else if (response !== undefined && !replyMsg) {
          const shown = message("assistant", response);
          replyMsg = shown;
          updateChatbotState((prev) => ({ ...prev, messages: [...prev.messages, shown], isThinking: false }));
          if (!speech) logReply();
        }
      };

      const finished = askChatbot(
        settings.openRouterApiKey,
        settings.fastModel,
        before.interviewQuestionFull || before.interviewQuestion,
        before.messages,
        question,
        getTiming?.(),
        level,
        settings.interviewerName || "Hobbs",
        speech ? (delta) => speech.push(delta) : undefined,
        readCanvas?.(),
        round,
        controller.signal,
        personality,
      )
        .then((text) => {
          response = text;
          if (!over) speech?.end(text);
        })
        .catch((e) => {
          failure = e instanceof Error ? e.message : "Failed to get response";
          if (!over) speech?.stop();
        })
        .then(showReply);

      const reply = {
        settle: logReply,
        /** You talked over him: keep only what you heard. */
        cutOff: () => {
          if (over) return;
          const said = heardText();
          over = true;
          controller.abort();
          speech?.stop();
          const full = response === undefined ? undefined : stripMarkdown(response);
          const shown = replyMsg;
          // Cut on the very last word: he said it all.
          if (full === undefined || said.length < full.length * 0.95) {
            replyMsg = said ? { ...(shown ?? message("assistant", "")), text: `${said} \u2014` } : undefined;
          }
          const kept = replyMsg;
          updateChatbotState((prev) => {
            const others = prev.messages.filter((m) => m !== shown);
            return { ...prev, isThinking: false, messages: kept ? [...others, kept] : others };
          });
          logReply();
        },
      };

      return {
        finished,
        isPending: () => sent && !over && (speech ? !heard : response === undefined),
        send: () => {
          replyRef.current?.settle();
          replyRef.current = reply;
          sent = true;
          quietAt = source === "voice" ? (turnRef.current?.quietSince ?? 0) : 0;
          thinkingRef.current = null;
          listenerRef.current?.resetStrictness();
          const asked = message("user", question);
          userMsg = asked;
          updateChatbotState((prev) => ({
            ...prev,
            messages: [...prev.messages, asked],
            isThinking: response === undefined && failure === undefined,
            error: undefined,
            voiceTranscript: "",
          }));
          if (!speech) logQuestion();
          speech?.release();
          showReply();
        },
        cancel: () => {
          over = true;
          controller.abort();
          speech?.stop();
          if (!sent) return;
          if (replyRef.current === reply) replyRef.current = undefined;
          const gone = new Set([userMsg, replyMsg]);
          updateChatbotState((prev) => ({
            ...prev,
            isThinking: false,
            messages: prev.messages.filter((m) => !gone.has(m)),
          }));
        },
      };
    },
    [settings, chatbotStateRef, startedAtMs, getTiming, readCanvas, round, personality, onRecordCustomEvent, updateChatbotState],
  );

  /** The interview has ended: Hobbs says nothing more, whatever was still on its way. */
  const overRef = useRef(false);

  const handleSend = useCallback(
    async (question: string, source: "text" | "voice") => {
      if (overRef.current) return;
      // Words you had started to say hands-free go along with what you send.
      const spoken = turnRef.current?.reset() ?? "";
      const reply = prepareReply(joinAnswer(spoken, question), source);
      reply.send();
      await reply.finished;
    },
    [prepareReply],
  );

  const waitingLinesRef = useRef<{ text: string; action: RecordedAction | null }[]>([]);
  /** You've left the interview: a line that arrives now isn't said, and the mic stays closed. */
  const goneRef = useRef(false);

  /** A message the interviewer starts on their own: a pacing nudge or a curveball. */
  const addInterviewerMessage = useCallback(
    (text: string, action: RecordedAction | null) => {
      if (goneRef.current || overRef.current) return;
      if (listenerRef.current && (turnRef.current?.isBusy || isSpeaking())) {
        // Hands-free: one at a time. He says it when you've finished and he's done with his reply.
        waitingLinesRef.current.push({ text, action });
        return;
      }
      replyRef.current?.settle();
      replyRef.current = undefined;
      const msg: ChatbotMessage = {
        role: "assistant",
        text,
        timestamp: new Date().toISOString(),
        elapsedMs: startedAtMs ? Date.now() - startedAtMs : 0,
        source: "text",
      };
      updateChatbotState((prev) => ({ ...prev, messages: [...prev.messages, msg] }));
      if (action) onRecordCustomEvent?.(action, text);
      // Don't talk over the candidate while they're speaking a question.
      if (settings.speakReplies && !chatbotStateRef.current.isListening) {
        speakText(text, settings.replyVoice);
      }
    },
    [startedAtMs, onRecordCustomEvent, updateChatbotState, settings.speakReplies, settings.replyVoice, chatbotStateRef],
  );

  const closeMic = () => {
    turnRef.current?.reset();
    turnRef.current = undefined;
    listenerRef.current?.stop();
    listenerRef.current = undefined;
  };

  const handleStartListening = useCallback(() => {
    // Stop talking while you ask, so the mic doesn't pick up the reply.
    stopSpeaking();
    // Push-to-talk and hands-free mode share the mic; pressing the button switches to push-to-talk.
    if (listenerRef.current) {
      closeMic();
      updateChatbotState((prev) => ({ ...prev, conversationOn: false, conversationPhase: undefined }));
    }
    if (!voiceInputRef.current) {
      voiceInputRef.current = new VoiceInput(settings.geminiApiKey, settings.audioModel);
    } else {
      voiceInputRef.current.updateModel(settings.audioModel);
    }
    voiceInputRef.current.setOnPartialTranscript((text) => {
      updateChatbotState((prev) => ({ ...prev, voiceTranscript: text }));
    });
    voiceInputRef.current.startListening();
    updateChatbotState((prev) => ({ ...prev, isListening: true, voiceTranscript: "" }));
  }, [settings, updateChatbotState]);

  const handleStopListening = useCallback(async () => {
    if (!voiceInputRef.current) return;
    updateChatbotState((prev) => ({ ...prev, isListening: false, isTranscribing: true }));
    try {
      const text = await voiceInputRef.current.stopAndTranscribe();
      if (text.trim()) {
        const { isThinking } = chatbotStateRef.current;
        if (!isThinking) {
          await handleSend(text.trim(), "voice");
        } else {
          updateChatbotState((prev) => ({ ...prev, voiceTranscript: "", error: "Still processing previous message" }));
        }
      }
    } catch (err) {
      updateChatbotState((prev) => ({
        ...prev,
        isTranscribing: false,
        error: err instanceof Error ? err.message : "Voice transcription failed",
      }));
    } finally {
      updateChatbotState((prev) => ({ ...prev, isTranscribing: false, voiceTranscript: "" }));
    }
  }, [handleSend, updateChatbotState]);

  const clearMessages = useCallback(() => {
    turnRef.current?.reset();
    replyRef.current = undefined;
    stopSpeaking();
    updateChatbotState((prev) => ({ ...prev, messages: [], error: undefined }));
  }, [updateChatbotState]);

  const toggleOpen = useCallback(() => {
    updateChatbotState((prev) => ({ ...prev, isOpen: !prev.isOpen }));
  }, [updateChatbotState]);

  const setQuestion = useCallback((full: string, short: string) => {
    updateChatbotState((prev) => ({ ...prev, interviewQuestion: short, interviewQuestionFull: full }));
  }, [updateChatbotState]);

  // ---- Hands-free conversation mode ----
  const prepareReplyRef = useRef(prepareReply);
  prepareReplyRef.current = prepareReply;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  // Turn-taking: when you last made a sound, whether Hobbs already re-asked this turn, and thinking time.
  const quietSinceRef = useRef(Date.now());
  // Hobbs messages that shouldn't be re-asked: ones already re-asked, and the re-asks themselves.
  const noReaskRef = useRef(new WeakSet<ChatbotMessage>());
  const reaskingRef = useRef(false);
  const addInterviewerMessageRef = useRef(addInterviewerMessage);
  addInterviewerMessageRef.current = addInterviewerMessage;

  /** "Let me think": Hobbs gives you time and stays quiet until you speak again. */
  const giveTime = useCallback(
    (text: string) => {
      const msg: ChatbotMessage = {
        role: "user",
        text,
        timestamp: new Date().toISOString(),
        elapsedMs: startedAtMs ? Date.now() - startedAtMs : 0,
        source: "voice",
      };
      updateChatbotState((prev) => ({ ...prev, messages: [...prev.messages, msg] }));
      onRecordCustomEvent?.("candidate_question", `[voice] ${text}`);
      thinkingRef.current = { since: Date.now(), checkedIn: false };
      addInterviewerMessageRef.current(takeYourTimeLine(personality), "interviewer_response");
    },
    [startedAtMs, onRecordCustomEvent, updateChatbotState, personality],
  );
  const giveTimeRef = useRef(giveTime);
  giveTimeRef.current = giveTime;

  const sayWaitingLines = () => {
    const next = waitingLinesRef.current.shift();
    if (next) addInterviewerMessageRef.current(next.text, next.action);
  };

  const stopConversation = useCallback(() => {
    thinkingRef.current = null;
    closeMic();
    for (const line of waitingLinesRef.current.splice(0)) addInterviewerMessageRef.current(line.text, line.action);
    updateChatbotState((prev) => ({
      ...prev,
      conversationOn: false,
      conversationMuted: false,
      conversationPhase: undefined,
    }));
  }, [updateChatbotState]);

  const startConversation = useCallback(async () => {
    if (listenerRef.current) return;
    if (voiceInputRef.current && chatbotStateRef.current.isListening) {
      await voiceInputRef.current.stopAndTranscribe().catch(() => "");
    }
    const listener: ConversationListener = new ConversationListener({
      isBlocked: () =>
        pausedRef.current ||
        Boolean(chatbotStateRef.current.conversationMuted) ||
        (!settingsRef.current.conversationBargeIn && isSpeaking() && !turn.isReplyPending),
      isInterviewerSpeaking: isAudiblySpeaking,
      onSpeechStart: () => turn.speechStarted(),
      onCutOff: () => turn.micCutOff(),
      onPause: (pieceId, wav) => turn.paused(pieceId, wav),
    });
    const turn = new VoiceTurn({
      transcribe: async (wav, signal) => {
        const s = settingsRef.current;
        const segments = await transcribeAudio(s.geminiApiKey, s.audioModel, wav, { quick: true, signal });
        return segments.map((seg) => seg.text).join(" ");
      },
      prepareReply: (text) => prepareReplyRef.current(text, "voice"),
      giveTime: (text) => giveTimeRef.current(text),
      voice: {
        isSpeaking,
        pause: pauseSpeaking,
        resume: resumeSpeaking,
        said: saidSoFar,
        isNearlyDone,
        cutOff: () => {
          replyRef.current?.cutOff();
          replyRef.current = undefined;
          stopSpeaking();
        },
      },
      listener,
      pauseMs: () => settingsRef.current.conversationSilenceMs || 2000,
      onError: (err) =>
        updateChatbotState((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : "Voice transcription failed",
        })),
    });
    try {
      await listener.start();
    } catch (err) {
      updateChatbotState((prev) => ({
        ...prev,
        // Here you can type instead.
        isOpen: true,
        error:
          err instanceof Error && err.name === "NotAllowedError"
            ? "Microphone access was blocked. Allow the microphone for this site to talk, or type here."
            : "Couldn't start the microphone. You can type here instead.",
      }));
      return;
    }
    if (goneRef.current || overRef.current || listenerRef.current) return listener.stop();
    listenerRef.current = listener;
    turnRef.current = turn;
    updateChatbotState((prev) => ({
      ...prev,
      conversationOn: true,
      conversationMuted: false,
      conversationPhase: "listening",
    }));
  }, [chatbotStateRef, updateChatbotState]);

  /** The interview starts, or goes on after you left it: Hobbs says his first line and the mic opens. */
  const openInterview = useCallback(
    (line: string) => {
      overRef.current = false;
      addInterviewerMessageRef.current(line, "interviewer_response");
      // The web build can't turn speech into text without a key, so there you type.
      if (settingsRef.current.geminiApiKey) void startConversation();
      else updateChatbotState((prev) => ({ ...prev, isOpen: true }));
    },
    [startConversation, updateChatbotState],
  );

  /** The interview ends: Hobbs stops, even mid-word, and the mic closes. */
  const endInterview = useCallback(() => {
    overRef.current = true;
    waitingLinesRef.current = [];
    if (isSpeaking() || chatbotStateRef.current.isThinking) replyRef.current?.cutOff();
    replyRef.current = undefined;
    stopConversation();
    stopSpeaking();
    if (chatbotStateRef.current.isListening) {
      voiceInputRef.current?.cancel();
      updateChatbotState((prev) => ({ ...prev, isListening: false, voiceTranscript: "" }));
    }
  }, [chatbotStateRef, stopConversation, updateChatbotState]);

  const toggleConversation = useCallback(() => {
    if (listenerRef.current) stopConversation();
    else void startConversation();
  }, [startConversation, stopConversation]);

  const toggleConversationMute = useCallback(() => {
    updateChatbotState((prev) => ({ ...prev, conversationMuted: !prev.conversationMuted }));
  }, [updateChatbotState]);

  /** Live mic level (0..1) for the on-screen meter. */
  const getConversationLevel = useCallback(() => listenerRef.current?.level ?? 0, []);

  /** Re-ask once after a long silence, or check in once during thinking time. */
  const tickTurnTaking = (state: ChatbotState) => {
    const now = Date.now();
    const busy =
      pausedRef.current ||
      state.conversationMuted ||
      state.isThinking ||
      Boolean(turnRef.current?.isBusy) ||
      reaskingRef.current ||
      isSpeaking() ||
      isTyping(lastTypedAt?.());
    if (busy) {
      quietSinceRef.current = now;
      return;
    }
    const quietMs = now - quietSinceRef.current;
    const s = settingsRef.current;
    const thinking = thinkingRef.current;
    if (thinking) {
      const checkInMs = (s.conversationThinkingSeconds ?? 120) * 1000;
      if (!thinking.checkedIn && checkInMs > 0 && now - thinking.since >= checkInMs && quietMs >= 5000) {
        thinking.checkedIn = true;
        addInterviewerMessageRef.current(checkInLine(personality), "interviewer_response");
      }
      return;
    }
    const last = state.messages[state.messages.length - 1];
    if (
      !shouldReask({
        lastAssistantText: last?.role === "assistant" ? last.text : undefined,
        quietMs,
        idleSeconds: s.conversationReaskSeconds ?? 20,
        alreadyReasked: Boolean(last && noReaskRef.current.has(last)),
      })
    ) {
      return;
    }
    noReaskRef.current.add(last);
    reaskingRef.current = true;
    void askChatbot(
      s.openRouterApiKey,
      s.fastModel,
      state.interviewQuestionFull || state.interviewQuestion,
      state.messages,
      REASK_INSTRUCTION,
      getTiming?.(),
      normalizeTargetLevel(s.targetLevel),
      s.interviewerName || "Hobbs",
      undefined,
      round && readCanvas?.(),
      round,
      undefined,
      personality,
    )
      .then((text) => {
        // Don't talk over an answer that started meanwhile.
        if (text.trim() && !turnRef.current?.isBusy && chatbotStateRef.current.messages[chatbotStateRef.current.messages.length - 1] === last) {
          addInterviewerMessageRef.current(text.trim(), "interviewer_response");
          // Mark the re-ask itself so it isn't re-asked in turn.
          window.setTimeout(() => {
            const added = chatbotStateRef.current.messages[chatbotStateRef.current.messages.length - 1];
            if (added?.role === "assistant") noReaskRef.current.add(added);
          }, 0);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        reaskingRef.current = false;
        quietSinceRef.current = Date.now();
      });
  };
  const tickTurnTakingRef = useRef(tickTurnTaking);
  tickTurnTakingRef.current = tickTurnTaking;

  /** True when Hobbs may speak up on his own: nobody's talking and you haven't asked for time to think. */
  const canSpeakUp = useCallback(() => {
    const state = chatbotStateRef.current;
    const last = state.messages[state.messages.length - 1];
    const lastAnswer = [...state.messages].reverse().find((m) => m.role === "user");
    if (state.isThinking || state.isListening || state.isTranscribing || isSpeaking()) return false;
    if (isTyping(lastTypedAt?.())) return false;
    if (turnRef.current?.isBusy || reaskingRef.current || thinkingRef.current) return false;
    if (lastAnswer && asksForThinkingTime(lastAnswer.text)) return false;
    // One question at a time: leave a fresh one from Hobbs alone.
    if (last?.role === "assistant" && last.text.includes("?") && Date.now() - Date.parse(last.timestamp) < 60_000) return false;
    // Hands-free: wait for a short silence. (Muted counts as busy, so he stays quiet then too.)
    return !listenerRef.current || Date.now() - quietSinceRef.current >= NUDGE_RULES.quietMs;
  }, [chatbotStateRef, lastTypedAt]);

  /** Something Hobbs noticed on the canvas. Said once: it's never re-asked if you'd rather keep drawing. */
  const nudge = useCallback(
    (text: string) => {
      addInterviewerMessage(text, "interviewer_nudge");
      window.setTimeout(() => {
        const added = chatbotStateRef.current.messages[chatbotStateRef.current.messages.length - 1];
        if (added?.role === "assistant") noReaskRef.current.add(added);
      }, 0);
    },
    [addInterviewerMessage, chatbotStateRef],
  );

  // Keep the on-screen state (listening / hearing / thinking / speaking / muted) current.
  useEffect(() => {
    if (!chatbotState.conversationOn) return undefined;
    const interval = window.setInterval(() => {
      const state = chatbotStateRef.current;
      if (waitingLinesRef.current.length && !turnRef.current?.isBusy && !isSpeaking()) sayWaitingLines();
      tickTurnTakingRef.current(state);
      let phase: ConversationPhase;
      if (pausedRef.current) phase = "paused";
      else if (state.conversationMuted) phase = "muted";
      else if (isAudiblySpeaking()) phase = "speaking";
      else if (listenerRef.current?.hearingSpeech) phase = "hearing";
      else if (state.isThinking) phase = "thinking";
      else if (isSpeaking()) phase = "speaking";
      else if (turnRef.current?.isTranscribing) phase = "transcribing";
      else phase = "listening";
      if (phase !== state.conversationPhase) {
        updateChatbotState((prev) => ({ ...prev, conversationPhase: phase }));
      }
    }, 120);
    return () => window.clearInterval(interval);
  }, [chatbotState.conversationOn, chatbotStateRef, updateChatbotState]);

  // Close the mic when the page goes away.
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
      turnRef.current?.reset();
      listenerRef.current?.stop();
      if (chatbotStateRef.current.isListening) voiceInputRef.current?.cancel();
    };
  }, [chatbotStateRef]);

  return {
    chatbotState,
    handleSend,
    handleStartListening,
    handleStopListening,
    toggleOpen,
    setQuestion,
    clearMessages,
    addInterviewerMessage,
    canSpeakUp,
    nudge,
    openInterview,
    endInterview,
    toggleConversation,
    stopConversation,
    toggleConversationMute,
    getConversationLevel,
  };
}
