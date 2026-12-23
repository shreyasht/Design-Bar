import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatbotMessage, ChatbotState } from "../../entities/chatbot";
import type { SessionKind } from "../../entities/coding";
import type { RecordedAction } from "../../features/recorder";
import {
  FILLER_GRACE_MS,
  NUDGE_RULES,
  REASK_INSTRUCTION,
  isTyping,
  askChatbot,
  asksForThinkingTime,
  checkInLine,
  endsWithFiller,
  joinAnswer,
  shouldReask,
  takeYourTimeLine,
  type InterviewTiming,
} from "../../features/chatbot";
import { loadChatDraft, saveChatDraft } from "../../shared/lib/storage/sessionDrafts";
import { VoiceInput } from "../../features/chatbot";
import type { Settings } from "../../features/settings";
import { isAudiblySpeaking, isSpeaking, speakText, startSpeechStream, stopSpeaking, type SpeechStream } from "../../shared/lib/audio/speech";
import { ConversationListener } from "../../shared/lib/audio/ConversationListener";
import { transcribeAudio } from "../../shared/lib/gemini";
import type { ConversationPhase } from "../../entities/chatbot";
import { normalizeTargetLevel, targetLevelLabels } from "../../entities/settings/model/types";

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
  /** Which interview this is; decides how Jarvis behaves. */
  kind?: SessionKind;
  /** When you last typed in the editor (Date.now()). Typing counts as being busy, so he waits. */
  lastTypedAt?: () => number | undefined;
  /** The open canvas; the chat is saved and restored per canvas. */
  canvasId?: string;
  onRecordCustomEvent?: (action: RecordedAction, summary: string) => void;
};

export function useChatbotProcess(options: ChatbotProcessOptions) {
  const { settings, chatbotStateRef, startedAtMs, getTiming, readCanvas, kind, lastTypedAt, canvasId, onRecordCustomEvent } = options;
  const codingLevel = kind === "coding" ? normalizeTargetLevel(settings.targetLevel) : undefined;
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

  const updateChatbotState = useCallback((updater: (prev: ChatbotState) => ChatbotState) => {
    setChatbotState((prev) => {
      const next = updater(prev);
      chatbotStateRef.current = next;
      return next;
    });
  }, [chatbotStateRef]);

  const handleSend = useCallback(
    async (question: string, source: "text" | "voice") => {
      stopSpeaking();
      const current = chatbotStateRef.current;
      const userMsg: ChatbotMessage = {
        role: "user",
        text: question,
        timestamp: new Date().toISOString(),
        elapsedMs: startedAtMs ? Date.now() - startedAtMs : 0,
        source,
      };

      updateChatbotState((prev) => ({
        ...prev,
        messages: [...prev.messages, userMsg],
        isThinking: true,
        error: undefined,
        voiceTranscript: "",
      }));

      onRecordCustomEvent?.("candidate_question", `[${source}] ${question}`);

      // Speak the reply as it streams in, starting after the first sentence.
      const stream: SpeechStream | null = settings.speakReplies ? startSpeechStream(settings.replyVoice) : null;
      try {
        const response = await askChatbot(
          settings.openRouterApiKey,
          settings.fastModel,
          current.interviewQuestionFull || current.interviewQuestion,
          current.messages,
          question,
          getTiming?.(),
          targetLevelLabels[normalizeTargetLevel(settings.targetLevel)],
          settings.interviewerName || "Jarvis",
          stream ? (delta) => stream.push(delta) : undefined,
          readCanvas?.(),
          codingLevel,
        );

        const assistantMsg: ChatbotMessage = {
          role: "assistant",
          text: response,
          timestamp: new Date().toISOString(),
          elapsedMs: startedAtMs ? Date.now() - startedAtMs : 0,
          source: "text",
        };

        updateChatbotState((prev) => ({
          ...prev,
          messages: [...prev.messages, assistantMsg],
          isThinking: false,
        }));

        onRecordCustomEvent?.("interviewer_response", response);

        stream?.end(response);
      } catch (e) {
        if (stream) stopSpeaking();
        updateChatbotState((prev) => ({
          ...prev,
          isThinking: false,
          error: e instanceof Error ? e.message : "Failed to get response",
        }));
      }
    },
    [settings, chatbotStateRef, startedAtMs, getTiming, readCanvas, codingLevel, onRecordCustomEvent, updateChatbotState],
  );

  /** A message the interviewer starts on their own: a pacing nudge or a curveball. */
  const addInterviewerMessage = useCallback(
    (text: string, action: RecordedAction | null) => {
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

  const handleStartListening = useCallback(() => {
    // Stop talking while you ask, so the mic doesn't pick up the reply.
    stopSpeaking();
    // Push-to-talk and hands-free mode share the mic; pressing the button switches to push-to-talk.
    if (listenerRef.current) {
      listenerRef.current.stop();
      listenerRef.current = undefined;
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
  const listenerRef = useRef<ConversationListener>();
  const transcribingRef = useRef(false);
  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  // Turn-taking: an answer held back because it ended on "um"/"and", when you
  // last made a sound, whether Jarvis already re-asked this turn, and thinking time.
  const heldTextRef = useRef("");
  const heldTimerRef = useRef<number>();
  const quietSinceRef = useRef(Date.now());
  // Jarvis messages that shouldn't be re-asked: ones already re-asked, and the re-asks themselves.
  const noReaskRef = useRef(new WeakSet<ChatbotMessage>());
  const reaskingRef = useRef(false);
  const thinkingRef = useRef<{ since: number; checkedIn: boolean } | null>(null);
  const addInterviewerMessageRef = useRef(addInterviewerMessage);
  addInterviewerMessageRef.current = addInterviewerMessage;

  const clearHeld = () => {
    window.clearTimeout(heldTimerRef.current);
    heldTimerRef.current = undefined;
    heldTextRef.current = "";
  };

  /** Send a finished spoken answer, or handle a request for thinking time. */
  const deliverAnswer = useCallback(
    async (text: string) => {
      thinkingRef.current = null;
      if (asksForThinkingTime(text)) {
        // "Let me think": Jarvis gives you time and stays quiet until you speak again.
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
        addInterviewerMessageRef.current(takeYourTimeLine(), "interviewer_response");
        return;
      }
      await handleSendRef.current(text, "voice");
    },
    [startedAtMs, onRecordCustomEvent, updateChatbotState],
  );

  /** Send what's held unless you've started talking again; then wait a little more. */
  const flushHeld = useCallback(() => {
    if (listenerRef.current?.hearingSpeech || transcribingRef.current) {
      heldTimerRef.current = window.setTimeout(() => flushHeld(), 1000);
      return;
    }
    const text = heldTextRef.current;
    clearHeld();
    if (text) void deliverAnswer(text);
  }, [deliverAnswer]);

  const stopConversation = useCallback(() => {
    clearHeld();
    thinkingRef.current = null;
    listenerRef.current?.stop();
    listenerRef.current = undefined;
    transcribingRef.current = false;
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
    const listener = new ConversationListener({
      silenceMs: settingsRef.current.conversationSilenceMs || 2000,
      isBlocked: () => {
        const state = chatbotStateRef.current;
        return Boolean(state.conversationMuted) || transcribingRef.current || state.isThinking || isSpeaking();
      },
      allowBargeIn: () => settingsRef.current.conversationBargeIn,
      isInterviewerSpeaking: isSpeaking,
      onBargeIn: () => stopSpeaking(),
      onUtterance: (wav) => {
        transcribingRef.current = true;
        const s = settingsRef.current;
        void transcribeAudio(s.geminiApiKey, s.audioModel, wav, { quick: true })
          .then(async (segments) => {
            const piece = segments.map((seg) => seg.text).join(" ").trim();
            transcribingRef.current = false;
            // Whisper sometimes "hears" noise as a lone word; skip that unless it continues a held answer.
            if (piece.replace(/[^\p{L}\p{N}]/gu, "").length < 2 && !heldTextRef.current) return;
            const text = joinAnswer(heldTextRef.current, piece);
            window.clearTimeout(heldTimerRef.current);
            heldTextRef.current = "";
            thinkingRef.current = null;
            if (endsWithFiller(text) && !asksForThinkingTime(text)) {
              // Trailing "um", "and", "so": you're probably mid-thought, so keep listening a bit longer.
              heldTextRef.current = text;
              heldTimerRef.current = window.setTimeout(() => flushHeld(), FILLER_GRACE_MS);
              return;
            }
            await deliverAnswer(text);
          })
          .catch((err) => {
            transcribingRef.current = false;
            updateChatbotState((prev) => ({
              ...prev,
              error: err instanceof Error ? err.message : "Voice transcription failed",
            }));
          });
      },
    });
    try {
      await listener.start();
    } catch (err) {
      updateChatbotState((prev) => ({
        ...prev,
        error:
          err instanceof Error && err.name === "NotAllowedError"
            ? "Microphone access was blocked. Allow the microphone for this site to talk hands-free."
            : "Couldn't start the microphone for conversation mode.",
      }));
      return;
    }
    listenerRef.current = listener;
    updateChatbotState((prev) => ({
      ...prev,
      conversationOn: true,
      conversationMuted: false,
      conversationPhase: "listening",
    }));
  }, [chatbotStateRef, updateChatbotState]);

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
      state.conversationMuted ||
      state.isThinking ||
      transcribingRef.current ||
      reaskingRef.current ||
      isSpeaking() ||
      Boolean(heldTextRef.current) ||
      Boolean(listenerRef.current?.hearingSpeech) ||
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
        addInterviewerMessageRef.current(checkInLine(), "interviewer_response");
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
      targetLevelLabels[normalizeTargetLevel(s.targetLevel)],
      s.interviewerName || "Jarvis",
      undefined,
      codingLevel && readCanvas?.(),
      codingLevel,
    )
      .then((text) => {
        // Don't talk over an answer that started meanwhile.
        if (text.trim() && chatbotStateRef.current.messages[chatbotStateRef.current.messages.length - 1] === last) {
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

  /** True when Jarvis may speak up on his own: nobody's talking and you haven't asked for time to think. */
  const canSpeakUp = useCallback(() => {
    const state = chatbotStateRef.current;
    const last = state.messages[state.messages.length - 1];
    const lastAnswer = [...state.messages].reverse().find((m) => m.role === "user");
    if (state.isThinking || state.isListening || state.isTranscribing || isSpeaking()) return false;
    if (isTyping(lastTypedAt?.())) return false;
    if (transcribingRef.current || reaskingRef.current || heldTextRef.current || thinkingRef.current) return false;
    if (lastAnswer && asksForThinkingTime(lastAnswer.text)) return false;
    // One question at a time: leave a fresh one from Jarvis alone.
    if (last?.role === "assistant" && last.text.includes("?") && Date.now() - Date.parse(last.timestamp) < 60_000) return false;
    // Hands-free: wait for a short silence. (Muted counts as busy, so he stays quiet then too.)
    return !listenerRef.current || Date.now() - quietSinceRef.current >= NUDGE_RULES.quietMs;
  }, [chatbotStateRef, lastTypedAt]);

  /** Something Jarvis noticed on the canvas. Said once: it's never re-asked if you'd rather keep drawing. */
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
      tickTurnTakingRef.current(state);
      let phase: ConversationPhase;
      if (state.conversationMuted) phase = "muted";
      else if (transcribingRef.current) phase = "transcribing";
      else if (isAudiblySpeaking()) phase = "speaking";
      else if (state.isThinking) phase = "thinking";
      else if (isSpeaking()) phase = "speaking";
      else if (listenerRef.current?.hearingSpeech) phase = "hearing";
      else phase = "listening";
      if (phase !== state.conversationPhase) {
        updateChatbotState((prev) => ({ ...prev, conversationPhase: phase }));
      }
    }, 120);
    return () => window.clearInterval(interval);
  }, [chatbotState.conversationOn, chatbotStateRef, updateChatbotState]);

  // Close the mic when the page goes away.
  useEffect(
    () => () => {
      window.clearTimeout(heldTimerRef.current);
      listenerRef.current?.stop();
    },
    [],
  );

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
    toggleConversation,
    stopConversation,
    toggleConversationMute,
    getConversationLevel,
  };
}
