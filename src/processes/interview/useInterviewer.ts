import { useEffect, useRef } from "react";
import { unlockSpeech } from "../../shared/lib/audio/speech";
import type { useChatbotProcess } from "../chatbot";
import type { useRecordingProcess } from "../recording";

export const WELCOME_BACK = "Welcome back. Let's pick up where you left off.";

type InterviewerOptions = {
  recording: ReturnType<typeof useRecordingProcess>;
  chatbot: ReturnType<typeof useChatbotProcess>;
  enabled: boolean;
  /** His welcome and the problem. */
  welcome: () => string;
};

/**
 * Hobbs comes and goes with the interview: starting it is the only way to start him, he speaks
 * first, and he stops when it stops.
 */
export function useInterviewer({ recording, chatbot, enabled, welcome }: InterviewerOptions) {
  const { isRecording } = recording;
  const firstLineRef = useRef<() => string>();

  // Once the recording is running, so his words are on it.
  useEffect(() => {
    if (!isRecording) return undefined;
    if (enabled && firstLineRef.current) chatbot.openInterview(firstLineRef.current());
    firstLineRef.current = undefined;
    return chatbot.endInterview;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  /** Call these in the click that starts or resumes the interview. */
  return {
    start: () => {
      // An earlier interview on this problem is saved with its recording.
      chatbot.clearMessages();
      firstLineRef.current = welcome;
      unlockSpeech();
    },
    resume: () => {
      firstLineRef.current = () => WELCOME_BACK;
      unlockSpeech();
    },
  };
}
