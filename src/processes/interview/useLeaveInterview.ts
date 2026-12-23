import { useLayoutEffect, useState, type MutableRefObject } from "react";
import { closeTopDialog, type BackHandler } from "../../shared/lib/backButton";
import type { useRecordingProcess } from "../recording";

type LeaveOptions = {
  recording: ReturnType<typeof useRecordingProcess>;
  /** Stops what's going on here and saves the canvas or code. */
  putAway: () => Promise<void>;
  onGoHome?: () => void;
  backRef?: MutableRefObject<BackHandler | undefined>;
};

/** Going home from an interview: with the Home button, or with the browser's Back button, which asks first while it's running. */
export function useLeaveInterview({ recording, putAway, onGoHome, backRef }: LeaveOptions) {
  const [asked, setAsked] = useState(false);
  const asking = asked && recording.isRecording;

  // In the same moment the dialog appears, so a second press can't take it for just any open dialog and close it.
  useLayoutEffect(() => {
    if (!backRef) return undefined;
    backRef.current = () => {
      if (asking || closeTopDialog()) return false;
      if (!recording.isRecording) return putAway();
      setAsked(true);
      return false;
    };
    return () => {
      backRef.current = undefined;
    };
  });

  return {
    /** The Home button. It's off while the interview is running. */
    goHome: async () => {
      if (recording.isRecording) return;
      await putAway();
      onGoHome?.();
    },
    asking,
    stay: () => setAsked(false),
    leave: async () => {
      await putAway();
      await recording.leaveRecording();
      onGoHome?.();
    },
  };
}
