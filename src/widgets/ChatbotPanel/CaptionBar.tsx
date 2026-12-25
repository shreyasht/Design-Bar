import { Headphones, MessageCircle } from "lucide-react";
import type { ChatbotState } from "../../entities/chatbot";
import { Button } from "../../shared/components/ui/button";

type CaptionBarProps = {
  state: ChatbotState;
  /** The interview is on. */
  running: boolean;
  /** Turns hands-free on again after you ended it. */
  onTalk: () => void;
  /** Opens or closes the transcript. */
  onToggle: () => void;
  interviewerName: string;
};

/** Under the canvas or the code: what Hobbs said last, in case you missed a word. The transcript is one click away. */
export function CaptionBar({ state, running, onTalk, onToggle, interviewerName }: CaptionBarProps) {
  if (!running && state.messages.length === 0) return null;
  const error = state.isOpen ? undefined : state.error;
  const line = error ?? [...state.messages].reverse().find((m) => m.role === "assistant")?.text;
  return (
    <div className="caption-bar">
      <p className={error ? "caption-line caption-line--error" : "caption-line"} title={line}>
        {error ? null : <strong>{interviewerName}</strong>} {line}
      </p>
      {running && !state.conversationOn ? (
        <Button type="button" size="sm" onClick={onTalk} title="Talk hands-free">
          <Headphones aria-hidden="true" size={14} /> Talk
        </Button>
      ) : null}
      <Button type="button" variant="ghost" size="sm" aria-pressed={state.isOpen} onClick={onToggle}>
        <MessageCircle aria-hidden="true" size={14} /> {state.isOpen ? "Hide transcript" : "Transcript"}
      </Button>
    </div>
  );
}
