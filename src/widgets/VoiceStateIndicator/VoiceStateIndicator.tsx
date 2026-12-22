import { useEffect, useRef } from "react";
import { Loader2, Mic, MicOff, PhoneOff, Volume2 } from "lucide-react";
import type { ConversationPhase } from "../../entities/chatbot";

type Props = {
  phase: ConversationPhase;
  muted: boolean;
  getLevel: () => number;
  onToggleMute: () => void;
  onEnd: () => void;
  interviewerName?: string;
};

function label(phase: ConversationPhase, name: string): string {
  switch (phase) {
    case "listening":
      return `${name} is listening`;
    case "hearing":
      return "Hearing you";
    case "transcribing":
      return "Got it…";
    case "thinking":
      return `${name} is thinking`;
    case "speaking":
      return `${name} is speaking`;
    case "muted":
      return "Muted";
  }
}

const BARS = 5;

/** Floating voice-call style status: listening (live mic meter), thinking, speaking, muted. */
export function VoiceStateIndicator({ phase, muted, getLevel, onToggleMute, onEnd, interviewerName = "Jarvis" }: Props) {
  const barsRef = useRef<HTMLSpanElement>(null);

  // Animate the mic level meter without re-rendering React on every frame.
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const bars = barsRef.current?.children;
      if (bars) {
        const live = phase === "listening" || phase === "hearing";
        const level = live ? getLevel() : 0;
        for (let i = 0; i < bars.length; i++) {
          const el = bars[i] as HTMLElement;
          const shape = 1 - Math.abs(i - (BARS - 1) / 2) / BARS;
          const height = live ? Math.max(0.15, Math.min(1, level * 2.2 * shape + 0.12)) : 0.15;
          el.style.transform = `scaleY(${height.toFixed(3)})`;
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [phase, getLevel]);

  return (
    <div className={`voice-indicator voice-indicator--${phase}`} role="status" aria-live="polite">
      <span className="voice-indicator-orb" aria-hidden="true">
        {phase === "speaking" ? (
          <Volume2 size={16} />
        ) : phase === "thinking" || phase === "transcribing" ? (
          <Loader2 size={16} className="voice-indicator-spin" />
        ) : phase === "muted" ? (
          <MicOff size={16} />
        ) : (
          <Mic size={16} />
        )}
      </span>
      <span className="voice-indicator-label">{label(phase, interviewerName)}</span>
      {phase === "speaking" ? (
        <span className="voice-indicator-wave" aria-hidden="true">
          {Array.from({ length: BARS }, (_, i) => (
            <span key={i} style={{ animationDelay: `${i * 0.12}s` }} />
          ))}
        </span>
      ) : (
        <span className="voice-indicator-meter" ref={barsRef} aria-hidden="true">
          {Array.from({ length: BARS }, (_, i) => (
            <span key={i} />
          ))}
        </span>
      )}
      <button
        type="button"
        className="voice-indicator-button"
        onClick={onToggleMute}
        aria-label={muted ? "Unmute microphone" : "Mute microphone"}
        title={muted ? "Unmute" : "Mute"}
      >
        {muted ? <MicOff size={15} /> : <Mic size={15} />}
      </button>
      <button
        type="button"
        className="voice-indicator-button voice-indicator-button--end"
        onClick={onEnd}
        aria-label="End hands-free conversation"
        title="End hands-free mode"
      >
        <PhoneOff size={15} />
      </button>
    </div>
  );
}
