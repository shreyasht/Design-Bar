import { SettingsProvider } from "./app/providers/SettingsProvider";
import { ToastProvider } from "./app/providers/ToastProvider";
import { useScreens } from "./app/useScreens";
import { ToastContainer } from "./widgets/ToastContainer";
import { CodingPage } from "./pages/CodingPage";
import { EditorPage } from "./pages/EditorPage";
import { InterviewsPage } from "./pages/InterviewsPage";
import { LeadershipPage } from "./pages/LeadershipPage";
import { HomePage, NEW_INTERVIEW_PREFIX } from "./pages/HomePage";
import { CodeProblemsPage, DesignProblemsPage } from "./pages/ProblemsPage";
import { ScoresPage } from "./pages/ScoresPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ThemesPage } from "./pages/ThemesPage";
import { createCodingSession } from "./features/coding";
import { createLeadershipRound } from "./features/leadership";
import { setPendingQuestion, type SampleQuestion } from "./features/questions";
import type { CodingProblem, SessionKind } from "./entities/coding";
import type { ThemeId } from "./entities/leadership";
import type { PersonalityPick } from "./entities/personality";
import type { TargetLevel } from "./entities/settings";

export function App() {
  // The app opens on the home page; opening a session loads it in the editor.
  const { screen, under, openInterview, openProblems, openPage, goBack, goHome, backRef } = useScreens();

  async function openSession(canvasId: string, kind?: SessionKind) {
    // Loading a canvas marks it as the active one, which the editor opens.
    await window.canvasAPI.load(canvasId);
    openInterview(!kind || kind === "system-design" ? "editor" : kind);
  }

  async function newCodingSession(problem: CodingProblem, level: TargetLevel, personality?: PersonalityPick) {
    openInterview(await createCodingSession(problem, level, personality));
  }

  async function newLeadershipRound(theme: ThemeId | undefined, level: TargetLevel, personality?: PersonalityPick) {
    await createLeadershipRound(theme, level, personality);
    openInterview("leadership");
  }

  async function newSession(level: TargetLevel, personality?: PersonalityPick, sample?: SampleQuestion) {
    const stamp = new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    // A sample question names the session after itself; the editor puts it on the canvas.
    await window.canvasAPI.create(sample ? sample.title : `${NEW_INTERVIEW_PREFIX} · ${stamp}`, undefined, level, personality);
    setPendingQuestion(sample ?? null);
    openInterview("editor");
  }

  const openSettings = () => openPage("settings");
  // Under Settings there's either the interview it was opened from, or nothing.
  const shown = screen === "settings" ? under : screen;

  return (
    <SettingsProvider>
      <ToastProvider>
        {/* With Settings over an interview, the interview goes on but can't be reached until you're back. */}
        <div className="screen" {...(screen === "settings" ? { inert: "" } : {})}>
          {shown === undefined ? null : shown === "home" ? (
            <HomePage
              onOpenScores={() => openPage("scores")}
              onOpenInterviews={() => openPage("interviews")}
              onOpenSettings={openSettings}
              onStartCoding={newCodingSession}
              onSurpriseRound={(level, personality) => newLeadershipRound(undefined, level, personality)}
              onNewSession={newSession}
              onBrowseProblems={openProblems}
            />
          ) : shown === "scores" ? (
            <ScoresPage onGoHome={goHome} />
          ) : shown === "interviews" ? (
            <InterviewsPage onGoHome={goHome} onOpenSession={(id, kind) => void openSession(id, kind)} />
          ) : shown === "system-design-problems" ? (
            <DesignProblemsPage onGoHome={goHome} onStart={(q, level, personality) => newSession(level, personality, q)} />
          ) : shown === "coding-problems" || shown === "low-level-design-problems" ? (
            <CodeProblemsPage kind={shown === "coding-problems" ? "coding" : "low-level-design"} onGoHome={goHome} onStart={newCodingSession} />
          ) : shown === "leadership-problems" ? (
            <ThemesPage onGoHome={goHome} onStart={newLeadershipRound} />
          ) : shown === "leadership" ? (
            <LeadershipPage onGoHome={goHome} onOpenSettings={openSettings} backRef={backRef} />
          ) : shown === "coding" || shown === "low-level-design" ? (
            <CodingPage kind={shown} onGoHome={goHome} onOpenSettings={openSettings} backRef={backRef} />
          ) : (
            <EditorPage onGoHome={goHome} onOpenSettings={openSettings} backRef={backRef} />
          )}
        </div>
        {screen === "settings" ? <SettingsPage overInterview={Boolean(under)} onBack={goBack} /> : null}
        <ToastContainer />
      </ToastProvider>
    </SettingsProvider>
  );
}
