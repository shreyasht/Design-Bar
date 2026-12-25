import { useEffect, useRef, type MutableRefObject } from "react";
import type { ChatbotState } from "../../entities/chatbot";
import { MAX_EXTENSIONS, interviewLimitMs, type InterviewMeta } from "../../entities/recording/model/types";
import type { useChatbotProcess } from "../chatbot";
import type { useRecordingProcess } from "../recording";

type Pacing = { tenLeft: string; fiveLeft: string; timeUp: string; timeUpNoExtension: string };

export const DESIGN_PACING: Pacing = {
  tenLeft: "We've got about ten minutes left. Pick the part of your design you think is riskiest, and let's go deep on that.",
  fiveLeft: "About five minutes left. Let's start wrapping up. Where are the bottlenecks, and what would you improve with more time?",
  timeUp: "We're at time. Take a minute to sum up your design. If you need longer, you can extend the time.",
  timeUpNoExtension: "We're at time. Take a minute to sum up your design, and then we'll stop there.",
};

export const CODING_PACING: Pacing = {
  tenLeft: "We've got about ten minutes left. Tell me where you are, and what you still want to get done.",
  fiveLeft: "About five minutes left. Let's bring it to a close. What would you still check or change with more time?",
  timeUp: "We're at time. Take a minute to sum up your solution and what it costs. If you need longer, you can extend the time.",
  timeUpNoExtension: "We're at time. Take a minute to sum up your solution and what it costs, and then we'll stop there.",
};

export const LOW_LEVEL_PACING: Pacing = {
  tenLeft: CODING_PACING.tenLeft,
  fiveLeft: "About five minutes left, so let's leave the code there. Say two people use this at the very same moment. What could go wrong in your design, and what would you do about it?",
  timeUp: "We're at time. Take a minute to sum up your design and what you'd do next. If you need longer, you can extend the time.",
  timeUpNoExtension: "We're at time. Take a minute to sum up your design and what you'd do next, and then we'll stop there.",
};

export const LEADERSHIP_PACING: Pacing = {
  tenLeft: "We've got about ten minutes left, so I may move us along a little faster.",
  fiveLeft: "About five minutes left. Looking back at what you've told me, what would you do differently today?",
  timeUp: "We're at time. Finish what you were saying. If you need longer, you can extend the time.",
  timeUpNoExtension: "We're at time. Finish what you were saying, and then we'll stop there.",
};

type ClockOptions = {
  recording: ReturnType<typeof useRecordingProcess>;
  chatbot: ReturnType<typeof useChatbotProcess>;
  chatbotStateRef: MutableRefObject<ChatbotState>;
  pacing: Pacing;
  /** The one change to the question partway through: when it's due, and what he says. */
  curveball?: {
    enabled: boolean;
    isDue: (clock: { elapsedMs: number; leftMs: number; meta: InterviewMeta }) => boolean;
    write: () => Promise<string>;
  };
};

/** Interview clock: pacing nudges near the end, and one curveball partway through. */
export function useInterviewClock(options: ClockOptions) {
  const { recording } = options;
  const curveballPendingRef = useRef(false);
  // The clock ticks every second; read the latest state through a ref so the
  // timer isn't restarted on every render.
  const latest = useRef(options);
  latest.current = options;
  const clockRunning = recording.isRecording && !recording.isPaused && Boolean(recording.interview);
  useEffect(() => {
    if (!clockRunning) return undefined;
    const tick = () => {
      const { recording, chatbot, chatbotStateRef, pacing, curveball } = latest.current;
      const meta = recording.interview;
      if (!meta) return;
      const elapsed = recording.getActiveDurationMs();
      const limit = interviewLimitMs(meta);
      const limitMin = Math.round(limit / 60_000);
      const left = limit - elapsed;
      const checkpoints = [
        { key: `ten-left-${limitMin}`, due: limitMin >= 20 && left <= 10 * 60_000, text: pacing.tenLeft },
        { key: `five-left-${limitMin}`, due: limitMin >= 10 && left <= 5 * 60_000, text: pacing.fiveLeft },
        {
          key: `time-up-${limitMin}`,
          due: left <= 0,
          text: meta.extensions < MAX_EXTENSIONS ? pacing.timeUp : pacing.timeUpNoExtension,
        },
      ];
      const due = checkpoints.filter((c) => c.due && !meta.nudges.includes(c.key));
      if (due.length > 0) {
        // Only say the latest one, e.g. after resuming close to the end.
        const latestDue = due[due.length - 1];
        recording.updateInterview({ nudges: [...meta.nudges, ...due.map((c) => c.key)] });
        chatbot.addInterviewerMessage(latestDue.text, "interviewer_pacing");
        return;
      }
      if (
        curveball?.enabled &&
        !meta.curveball &&
        !curveballPendingRef.current &&
        curveball.isDue({ elapsedMs: elapsed, leftMs: left, meta }) &&
        !chatbotStateRef.current.isThinking &&
        !chatbotStateRef.current.isListening
      ) {
        curveballPendingRef.current = true;
        const atMs = elapsed;
        void curveball
          .write()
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
}
