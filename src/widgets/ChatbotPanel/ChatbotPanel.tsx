import { useEffect, useRef, useState } from "react";
import { Loader2, MessageCircle, Mic, SendHorizontal, Square, X, MessageCircleX, Volume2, VolumeX, Headphones, PanelRightClose } from "lucide-react";
import type { ChatbotMessage, ChatbotState } from "../../entities/chatbot";
import { Button } from "../../shared/components/ui/button";
import { Input } from "../../shared/components/ui/input";
import { ScrollArea } from "../../shared/components/ui/scroll-area";

type ChatbotPanelProps = {
  state: ChatbotState;
  /** The interview is on. Before it there's no Hobbs; after it only the transcript is left. */
  running: boolean;
  paused: boolean;
  onSend: (text: string) => void;
  onStartListening: () => void;
  onStopListening: () => void;
  onToggle: () => void;
  onClear: () => void;
  /** Whether replies are read aloud; leave undefined to hide the speaker button. */
  speakReplies?: boolean;
  onToggleSpeak?: () => void;
  /** Hands-free conversation mode. */
  conversationOn?: boolean;
  onToggleConversation?: () => void;
  interviewerName?: string;
  /** Shown before anything has been said. */
  emptyHint?: string;
};

function MessageBubble({ message, interviewerName }: { message: ChatbotMessage; interviewerName: string }) {
  const isUser = message.role === "user";
  return (
    <div
      className={`chatbot-message ${isUser ? "chatbot-message--user" : "chatbot-message--assistant"}`}
    >
      <span className="chatbot-message-label">{isUser ? "You" : interviewerName}</span>
      <span>{message.text}</span>
      {isUser && message.source && (
        <span className="chatbot-message-source-tag">
          {message.source === "voice" ? "voice" : "typed"}
        </span>
      )}
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="chatbot-message chatbot-message--assistant">
      <div className="chatbot-typing">
        <span className="chatbot-typing-dot chatbot-typing-dot--1" />
        <span className="chatbot-typing-dot chatbot-typing-dot--2" />
        <span className="chatbot-typing-dot chatbot-typing-dot--3" />
      </div>
    </div>
  );
}

export function ChatbotPanel({
  state,
  running,
  paused,
  onSend,
  onStartListening,
  onStopListening,
  onToggle,
  onClear,
  speakReplies,
  onToggleSpeak,
  conversationOn,
  onToggleConversation,
  interviewerName = "Hobbs",
  emptyHint = "Ask clarifying questions about the design problem — just like a real interview.",
}: ChatbotPanelProps) {
  const [input, setInput] = useState("");
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.messages.length, state.isThinking]);

  function handleSend() {
    const trimmed = input.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setInput("");
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (!running && state.messages.length === 0) return null;

  if (!state.isOpen) {
    // Collapsed: a slim tab on the right edge keeps the canvas clear.
    return (
      <div className="chatbot-tab" role="group" aria-label="Interviewer">
        {running && onToggleConversation && !conversationOn && (
          <button
            type="button"
            className="chatbot-tab-button chatbot-tab-button--talk"
            onClick={onToggleConversation}
            aria-label="Talk hands-free"
            title="Talk hands-free"
          >
            <Headphones size={18} />
          </button>
        )}
        <button
          type="button"
          className="chatbot-tab-button"
          onClick={onToggle}
          aria-label="Open transcript"
          title="Open transcript"
        >
          <MessageCircle size={18} />
          {state.messages.length > 0 && <span className="chatbot-fab-badge">{state.messages.length}</span>}
        </button>
      </div>
    );
  }

  const hasMessages = state.messages.length > 0 || state.isThinking || ((state.isListening || state.isTranscribing) && !!state.voiceTranscript);

  return (
    <div className="chatbot-panel" role="dialog" aria-label={`Chat with ${interviewerName}`}>
      <div className="chatbot-header">
        <div className="chatbot-header-title">{interviewerName} · Transcript</div>
        <div className="chatbot-header-actions">
          {running && onToggleConversation && (
            <Button
              type="button"
              variant={conversationOn ? "default" : "ghost"}
              size="icon"
              aria-label={conversationOn ? "End hands-free conversation" : "Talk hands-free"}
              title={conversationOn ? "Hands-free on: click to end" : "Talk hands-free (no button pressing)"}
              onClick={onToggleConversation}
            >
              <Headphones size={15} />
            </Button>
          )}
          {speakReplies !== undefined && onToggleSpeak && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={speakReplies ? "Turn off spoken replies" : "Turn on spoken replies"}
              title={speakReplies ? "Spoken replies on" : "Spoken replies off"}
              onClick={onToggleSpeak}
            >
              {speakReplies ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Clear chat"
            onClick={onClear}
            disabled={state.messages.length === 0 || state.isThinking}
          >
            <MessageCircleX size={15} />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Collapse transcript" title="Collapse" onClick={onToggle}>
            <PanelRightClose size={15} />
          </Button>
        </div>
      </div>

      <div className="chatbot-question-bar">
        {state.interviewQuestion ? (
          <span className="chatbot-question-text">{state.interviewQuestion}</span>
        ) : (
          <span className="chatbot-question-empty">Generate a question to get started</span>
        )}
      </div>

      <ScrollArea className="chatbot-messages">
        {!hasMessages && (
          <div className="chatbot-empty-state">
            <MessageCircle size={32} />
            <span>{emptyHint}</span>
          </div>
        )}
        {state.messages.map((msg, i) => (
          <MessageBubble key={`${msg.timestamp}-${i}`} message={msg} interviewerName={interviewerName} />
        ))}
        {(state.isListening || state.isTranscribing) && state.voiceTranscript && (
          <div className="chatbot-message chatbot-message--user chatbot-message--live">
            <span className="chatbot-message-label">
              You
              {state.isListening && (
                <span className="chatbot-voice-dots">
                  <span /><span /><span />
                </span>
              )}
            </span>
            <span>{state.voiceTranscript}</span>
          </div>
        )}
        {state.isThinking && <TypingIndicator />}
        <div ref={scrollEndRef} />
      </ScrollArea>

      {state.error && <div className="chatbot-error">{state.error}</div>}

      {running && (
        <div className="chatbot-input-row">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={`chatbot-mic-button ${state.isListening ? "chatbot-mic-button--listening" : ""} ${state.isTranscribing ? "chatbot-mic-button--transcribing" : ""}`}
            aria-label={state.isListening ? "Stop listening" : state.isTranscribing ? "Transcribing..." : "Start voice input"}
            onClick={state.isListening ? onStopListening : onStartListening}
            disabled={state.isTranscribing || (paused && !state.isListening)}
          >
            {state.isListening ? <Square size={14} /> : state.isTranscribing ? <Loader2 size={16} className="chatbot-spinner" /> : <Mic size={16} />}
          </Button>
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={paused ? "The interview is paused" : "Type a question..."}
            className="chatbot-text-input"
            disabled={state.isThinking || paused}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="chatbot-send-button"
            aria-label="Send"
            disabled={!input.trim() || state.isThinking}
            onClick={handleSend}
          >
            <SendHorizontal size={16} />
          </Button>
        </div>
      )}
    </div>
  );
}
