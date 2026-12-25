import { useEffect, useRef } from "react";
import { unlockSpeech } from "../../shared/lib/audio/speech";
import type { useChatbotProcess } from "../chatbot";
import type { useRecordingProcess } from "../recording";

export const WELCOME_BACK = "Welcome back. Let's pick up where you left off.";

type InterviewerOptions = {
  recording: ReturnType<typeof useRecordingProcess>;
  chatbot: ReturnType<typeof useChatbotProcess>;
  enabled: boolean;
  /** His welcome and the problem. Asked for once the interview is running, when it's settled who he is. */
  welcome: () => string;
};

/**
 * Hobbs comes and goes with the interview: starting it is the only way to start him, he speaks
 * first, and he stops when it stops.
 */
export function useInterviewer({ recording, chatbot, enabled, welcome }: InterviewerOptions) {
  const { isRecording } = recording;
  const beginRef = useRef<"start" | "resume">();

  // Once the recording is running, so his words are on it.
  useEffect(() => {
    if (!isRecording) return undefined;
    if (enabled && beginRef.current) chatbot.openInterview(beginRef.current === "resume" ? WELCOME_BACK : welcome());
    beginRef.current = undefined;
    return chatbot.endInterview;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  /** Call these in the click that starts or resumes the interview. */
  return {
    start: () => {
      // An earlier interview on this problem is saved with its recording.
      chatbot.clearMessages();
      beginRef.current = "start";
      unlockSpeech();
    },
    resume: () => {
      beginRef.current = "resume";
      unlockSpeech();
    },
  };
}
