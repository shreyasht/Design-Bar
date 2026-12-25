import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionKind } from "../entities/coding";
import type { BackHandler } from "../shared/lib/backButton";

type ProblemList = "system-design-problems" | "coding-problems" | "low-level-design-problems";
export type Screen = "home" | ProblemList | "editor" | "coding" | "low-level-design";
type Interview = Exclude<Screen, "home" | ProblemList>;
/** `steps`: how far this screen is from the home page. */
type Step = { screen?: Screen; steps?: number; dialog?: boolean } | null;

const screenInHistory = (): Screen => (history.state as Step)?.screen ?? "home";
const stepsFromHome = () => (history.state as Step)?.steps ?? (screenInHistory() === "home" ? 0 : 1);
const isInterview = (screen: Screen) => screen !== "home" && !screen.endsWith("-problems");

/**
 * Which screen shows, kept in the browser's history so Back and Forward move between them.
 * An interview is one step after the page it was started on: home, or the list of problems. The steps have no address of their own:
 * after a refresh the same screen opens again, on the interview that was open last.
 */
export function useScreens() {
  const [screen, setScreen] = useState<Screen>(screenInHistory);
  const screenRef = useRef(screen);
  const leavingRef = useRef(false);
  /** Set by the interview that's open: what the browser's Back button does there. */
  const backRef = useRef<BackHandler>();

  const show = useCallback((next: Screen) => {
    screenRef.current = next;
    setScreen(next);
  }, []);

  const open = useCallback(
    (next: Screen) => {
      const step = { screen: next, steps: stepsFromHome() + 1 };
      // Opened from a dialog, such as a scorecard: the screen takes that dialog's step.
      if (history.state?.dialog) history.replaceState(step, "");
      else history.pushState(step, "");
      show(next);
    },
    [show],
  );
  const openInterview = useCallback((next: Interview) => open(next), [open]);
  const openProblems = useCallback((kind: SessionKind) => open(`${kind}-problems`), [open]);

  /** From the list of problems, or an interview that's ready to be left. */
  const goHome = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    history.go(-stepsFromHome());
  }, []);

  useEffect(() => {
    const onPopState = async () => {
      const next = screenInHistory();
      if (next === screenRef.current) return;
      if (isInterview(screenRef.current) && !leavingRef.current) {
        const answer = backRef.current?.() ?? true;
        // Back has already happened by now, so staying means going forward again.
        if (answer === false) return history.forward();
        await answer;
        if (screenInHistory() !== next) return;
      }
      leavingRef.current = false;
      show(next);
    };
    const listener = () => void onPopState();
    // Two very quick presses of Back can reach past the home page before the first is undone. The browser
    // then asks about leaving the app; if you stay, the step forward got lost and is still to be made.
    const afterAsking = () =>
      window.setTimeout(() => {
        if (!isInterview(screenInHistory()) && isInterview(screenRef.current) && !leavingRef.current) history.forward();
      }, 200);
    window.addEventListener("popstate", listener);
    window.addEventListener("beforeunload", afterAsking);
    return () => {
      window.removeEventListener("popstate", listener);
      window.removeEventListener("beforeunload", afterAsking);
    };
  }, [show]);

  return { screen, openInterview, openProblems, goHome, backRef };
}
