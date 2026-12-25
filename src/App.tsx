import { SettingsProvider } from "./app/providers/SettingsProvider";
import { ToastProvider } from "./app/providers/ToastProvider";
import { useScreens } from "./app/useScreens";
import { ToastContainer } from "./widgets/ToastContainer";
import { CodingPage } from "./pages/CodingPage";
import { EditorPage } from "./pages/EditorPage";
import { HomePage, NEW_INTERVIEW_PREFIX } from "./pages/HomePage";
import { CodeProblemsPage, DesignProblemsPage } from "./pages/ProblemsPage";
import { createCodingSession } from "./features/coding";
import { setPendingQuestion, type SampleQuestion } from "./features/questions";
import type { CodingProblem, SessionKind } from "./entities/coding";
import type { TargetLevel } from "./entities/settings";

export function App() {
  // The app opens on the home dashboard; opening a session loads it in the editor.
  const { screen, openInterview, openProblems, goHome, backRef } = useScreens();

  async function openSession(canvasId: string, kind?: SessionKind) {
    // Loading a canvas marks it as the active one, which the editor opens.
    await window.canvasAPI.load(canvasId);
    openInterview(!kind || kind === "system-design" ? "editor" : kind);
  }

  async function newCodingSession(problem: CodingProblem, level: TargetLevel) {
    openInterview(await createCodingSession(problem, level));
  }

  async function newSession(level: TargetLevel, sample?: SampleQuestion) {
    const stamp = new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    // A sample question names the session after itself; the editor puts it on the canvas.
    await window.canvasAPI.create(sample ? sample.title : `${NEW_INTERVIEW_PREFIX} · ${stamp}`, undefined, level);
    setPendingQuestion(sample ?? null);
    openInterview("editor");
  }

  return (
    <SettingsProvider>
      <ToastProvider>
        {screen === "home" ? (
          <HomePage
            onOpenSession={(id, kind) => void openSession(id, kind)}
            onStartCoding={newCodingSession}
            onNewSession={newSession}
            onBrowseProblems={openProblems}
          />
        ) : screen === "system-design-problems" ? (
          <DesignProblemsPage onGoHome={goHome} onStart={(q, level) => newSession(level, q)} />
        ) : screen === "coding-problems" || screen === "low-level-design-problems" ? (
          <CodeProblemsPage kind={screen === "coding-problems" ? "coding" : "low-level-design"} onGoHome={goHome} onStart={newCodingSession} />
        ) : screen === "coding" || screen === "low-level-design" ? (
          <CodingPage kind={screen} onGoHome={goHome} backRef={backRef} />
        ) : (
          <EditorPage onGoHome={goHome} backRef={backRef} />
        )}
        <ToastContainer />
      </ToastProvider>
    </SettingsProvider>
  );
}
