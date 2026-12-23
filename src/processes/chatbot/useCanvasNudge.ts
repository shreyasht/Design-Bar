import { useEffect, useRef } from "react";
import type { ChatbotState } from "../../entities/chatbot";
import { CanvasWatcher, NUDGE_RULES, askForNudge, type NudgeInput } from "../../features/chatbot";
import type { Settings } from "../../features/settings";
import { normalizeTargetLevel, targetLevelLabels } from "../../entities/settings/model/types";

type CanvasNudgeOptions = {
  settings: Settings;
  /** The recording in progress; a new one starts with a clean slate. */
  sessionKey?: number;
  /** The interview clock is running. */
  running: boolean;
  getClock: () => { elapsedMs: number; limitMs: number } | undefined;
  /** The canvas as text (see sceneGraph.ts), or the code in a coding interview. */
  readCanvas: () => string;
  /** Asks the AI whether to speak up; the canvas version unless given another. */
  ask?: (apiKey: string, model: string, input: NudgeInput) => Promise<string | undefined>;
  chatbotStateRef: React.MutableRefObject<ChatbotState>;
  /** Nobody's talking or thinking, so Jarvis may say something on his own. */
  canSpeakUp: () => boolean;
  say: (text: string) => void;
};

/** Lets Jarvis follow the canvas during an interview and nudge when it goes off track. */
export function useCanvasNudge(options: CanvasNudgeOptions) {
  const latest = useRef(options);
  latest.current = options;
  const watcherRef = useRef(new CanvasWatcher());
  useEffect(() => {
    watcherRef.current = new CanvasWatcher();
  }, [options.sessionKey]);

  const active = options.running && options.settings.enableCanvasNudges;
  useEffect(() => {
    if (!active) return undefined;
    let looking = false;
    let waiting: { text: string; messages: number; sinceMs: number } | undefined;
    const tick = () => {
      const { getClock, readCanvas, chatbotStateRef, canSpeakUp, say, settings, ask = askForNudge } = latest.current;
      const clock = getClock();
      if (!clock) return;
      const state = chatbotStateRef.current;
      if (waiting) {
        // The talk moved on, or no quiet moment came: let it go rather than interrupt.
        if (state.messages.length !== waiting.messages || clock.elapsedMs - waiting.sinceMs > NUDGE_RULES.staleMs) {
          waiting = undefined;
        } else if (canSpeakUp()) {
          say(waiting.text);
          watcherRef.current.nudged(clock.elapsedMs);
          waiting = undefined;
        }
        return;
      }
      if (looking || state.isThinking) return;
      const look = watcherRef.current.due(clock.elapsedMs, clock.limitMs, readCanvas);
      if (!look) return;
      looking = true;
      const messages = state.messages.length;
      void ask(settings.openRouterApiKey, settings.fastModel, {
        question: state.interviewQuestionFull || state.interviewQuestion,
        history: state.messages,
        look,
        levelLabel: targetLevelLabels[normalizeTargetLevel(settings.targetLevel)],
        interviewerName: settings.interviewerName || "Jarvis",
      })
        .then((text) => {
          if (text) waiting = { text, messages, sinceMs: clock.elapsedMs };
        })
        .catch((err) => console.warn("Couldn't check the canvas:", err))
        .finally(() => {
          looking = false;
        });
    };
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [active]);
}
