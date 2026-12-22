import { useState } from "react";
import { SettingsProvider } from "./app/providers/SettingsProvider";
import { ToastProvider } from "./app/providers/ToastProvider";
import { ToastContainer } from "./widgets/ToastContainer";
import { EditorPage } from "./pages/EditorPage";
import { HomePage, NEW_INTERVIEW_PREFIX } from "./pages/HomePage";
import { setPendingQuestion, type SampleQuestion } from "./features/questions";

type View = "home" | "editor";

export function App() {
  // The app opens on the home dashboard; opening a session loads it in the editor.
  const [view, setView] = useState<View>("home");

  async function openSession(canvasId: string) {
    // Loading a canvas marks it as the active one, which the editor opens.
    await window.canvasAPI.load(canvasId);
    setView("editor");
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
            onOpenSession={(id) => void openSession(id)}
            onNewSession={() => void newSession()}
            onStartSample={(q) => void newSession(q)}
          />
        ) : (
          <EditorPage onGoHome={() => setView("home")} />
        )}
        <ToastContainer />
      </ToastProvider>
    </SettingsProvider>
  );
}
