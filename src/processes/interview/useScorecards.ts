import { useCallback, type MutableRefObject } from "react";
import { useSettings } from "../../app/providers/SettingsProvider";
import { useToast } from "../../app/providers/ToastProvider";
import type { ChatbotState } from "../../entities/chatbot";
import type { JudgeReport, RecordingSession } from "../../entities/recording";
import { saveScorecardToRepo } from "../../features/judge/lib/scorecard";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";

/** After a session is judged, saves its scorecard to the repo chosen in Settings (local mode, off by default). */
export function useScorecards(chatbotStateRef: MutableRefObject<ChatbotState>, sessionNameRef: MutableRefObject<string | undefined>) {
  const { settings } = useSettings();
  const { addToast } = useToast();
  return useCallback(
    (session: RecordingSession, report: JudgeReport) => {
      if (!LOCAL_AI || !settings.feedbackEnabled) return;
      const title = chatbotStateRef.current.interviewQuestion.trim() || sessionNameRef.current || session.canvasName || "Interview";
      void saveScorecardToRepo(session, report, title, {
        repoPath: settings.feedbackRepoPath,
        folder: settings.feedbackFolder || "interview-feedback",
        appName: settings.appName || "Solve Out Loud",
      })
        .then((result) => {
          if (result.pushed) {
            addToast({ title: "Scorecard saved", message: "Added to your scorecard repo and pushed.", variant: "info" });
          } else if (result.written) {
            addToast({
              title: "Scorecard saved, not pushed yet",
              message: "It's committed in your scorecard repo; the app will try pushing again in a few minutes.",
              variant: "warning",
            });
          } else {
            addToast({ title: "Couldn't save the scorecard", message: result.error ?? "Unknown error", variant: "error" });
          }
        })
        .catch(() => addToast({ title: "Couldn't save the scorecard", message: "The local server didn't answer.", variant: "error" }));
    },
    [settings, addToast, chatbotStateRef, sessionNameRef],
  );
}
