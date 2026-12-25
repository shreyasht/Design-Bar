import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, PhoneOff, Volume2 } from "lucide-react";
import type { ConversationPhase } from "../../entities/chatbot";

type Props = {
  phase: ConversationPhase;
  muted: boolean;
  getLevel: () => number;
  onToggleMute: () => void;
  onEnd: () => void;
  interviewerName?: string;
  /** Text shown above the pill while the interviewer speaks. */
  caption?: string;
};

type Position = { left: number; top: number };
const POSITION_KEY = "solve-out-loud.voicePill.position";
const MARGIN = 12;

function loadPosition(): Position | null {
  try {
    const raw = localStorage.getItem(POSITION_KEY);
    const p = raw ? (JSON.parse(raw) as Position) : null;
    return p && Number.isFinite(p.left) && Number.isFinite(p.top) ? p : null;
  } catch {
    return null;
  }
}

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
    case "paused":
      return "Interview paused";
  }
}

const BARS = 5;

/** Floating voice-call style status: listening (live mic meter), thinking, speaking, muted. */
export function VoiceStateIndicator({
  phase,
  muted,
  getLevel,
  onToggleMute,
  onEnd,
  interviewerName = "Hobbs",
  caption,
}: Props) {
  const barsRef = useRef<HTMLSpanElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Where the pill sits inside the canvas area. Null = the default corner (bottom left).
  const [position, setPosition] = useState<Position | null>(() => loadPosition());

  const clamp = useCallback((p: Position): Position => {
    const el = rootRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) return p;
    const maxLeft = Math.max(MARGIN, parent.clientWidth - el.offsetWidth - MARGIN);
    const maxTop = Math.max(MARGIN, parent.clientHeight - el.offsetHeight - MARGIN);
    return { left: Math.min(Math.max(MARGIN, p.left), maxLeft), top: Math.min(Math.max(MARGIN, p.top), maxTop) };
  }, []);

  // Keep a saved position on screen if the window got smaller.
  useEffect(() => {
    if (!position) return undefined;
    const onResize = () => setPosition((p) => (p ? clamp(p) : p));
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clamp]);

  // Drag the pill by anything except its buttons; the spot is remembered.
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button") || event.button !== 0) return;
    const el = rootRef.current;
    if (!el) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = { left: el.offsetLeft, top: el.offsetTop };
    el.setPointerCapture(event.pointerId);
    el.classList.add("voice-indicator--dragging");
    let latest = start;
    const move = (e: PointerEvent) => {
      latest = clamp({ left: start.left + e.clientX - startX, top: start.top + e.clientY - startY });
      setPosition(latest);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.classList.remove("voice-indicator--dragging");
      try {
        localStorage.setItem(POSITION_KEY, JSON.stringify(latest));
      } catch {
        // ignore
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const resetPosition = () => {
    setPosition(null);
    try {
      localStorage.removeItem(POSITION_KEY);
    } catch {
      // ignore
    }
  };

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
    <div
      ref={rootRef}
      className={`voice-indicator voice-indicator--${phase} ${position ? "voice-indicator--placed" : ""}`}
      style={position ? { left: position.left, top: position.top } : undefined}
      role="status"
      aria-live="polite"
      onPointerDown={onPointerDown}
      onDoubleClick={resetPosition}
      title="Drag to move. Double-click to put it back in the corner."
    >
      {caption ? (
        <div className={`voice-caption ${position && position.top < 120 ? "voice-caption--below" : ""}`}>{caption}</div>
      ) : null}
      <span className="voice-indicator-orb" aria-hidden="true">
        {phase === "speaking" ? (
          <Volume2 size={16} />
        ) : phase === "thinking" || phase === "transcribing" ? (
          <Loader2 size={16} className="voice-indicator-spin" />
        ) : phase === "muted" || phase === "paused" ? (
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
