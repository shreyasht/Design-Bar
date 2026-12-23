import { useCallback, useState } from "react";
import { SettingsProvider } from "./app/providers/SettingsProvider";
import { ToastProvider } from "./app/providers/ToastProvider";
import { ToastContainer } from "./widgets/ToastContainer";
import { CodingPage } from "./pages/CodingPage";
import { EditorPage } from "./pages/EditorPage";
import { HomePage, NEW_INTERVIEW_PREFIX } from "./pages/HomePage";
import { createCodingSession } from "./features/coding";
import { setPendingQuestion, type SampleQuestion } from "./features/questions";
import type { CodingProblem, SessionKind } from "./entities/coding";

type View = "home" | "editor" | "coding";

export function App() {
  // The app opens on the home dashboard; opening a session loads it in the editor.
  const [view, setView] = useState<View>("home");

  const goHome = useCallback(() => setView("home"), []);

  async function openSession(canvasId: string, kind?: SessionKind) {
    // Loading a canvas marks it as the active one, which the editor opens.
    await window.canvasAPI.load(canvasId);
    setView(kind === "coding" ? "coding" : "editor");
  }

  async function newCodingSession(problem: CodingProblem) {
    await createCodingSession(problem);
    setView("coding");
  }

  async function newSession(sample?: SampleQuestion) {
    const stamp = new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    // A sample question names the session after itself; the editor puts it on the canvas.
    await window.canvasAPI.create(sample ? sample.title : `${NEW_INTERVIEW_PREFIX} · ${stamp}`);
    setPendingQuestion(sample ?? null);
    setView("editor");
  }

  return (
    <SettingsProvider>
      <ToastProvider>
        {view === "home" ? (
          <HomePage
            onOpenSession={(id, kind) => void openSession(id, kind)}
            onStartCoding={newCodingSession}
            onNewSession={() => void newSession()}
            onStartSample={(q) => void newSession(q)}
          />
        ) : view === "coding" ? (
          <CodingPage onGoHome={goHome} />
        ) : (
          <EditorPage onGoHome={goHome} />
        )}
        <ToastContainer />
      </ToastProvider>
    </SettingsProvider>
  );
}
