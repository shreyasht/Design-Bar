import { useCallback, useEffect, useRef, useState } from "react";
import type { BackHandler } from "../shared/lib/backButton";

export type Screen = "home" | "editor" | "coding" | "low-level-design";

const screenInHistory = (): Screen => (history.state as { screen?: Screen } | null)?.screen ?? "home";

/**
 * Which screen shows, kept in the browser's history so Back and Forward move between them.
 * An interview is always one step after the home page. The steps have no address of their own:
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

  const openInterview = useCallback(
    (next: Exclude<Screen, "home">) => {
      // Opened from a dialog, such as a scorecard: the interview takes that dialog's step.
      if (history.state?.dialog) history.replaceState({ screen: next }, "");
      else history.pushState({ screen: next }, "");
      show(next);
    },
    [show],
  );

  /** For an interview that's ready to be left: goes back to the step before it. */
  const goHome = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    history.back();
  }, []);

  useEffect(() => {
    const onPopState = async () => {
      const next = screenInHistory();
      if (next === screenRef.current) return;
      if (next === "home" && !leavingRef.current) {
        const answer = backRef.current?.() ?? true;
        // Back has already happened by now, so staying means going forward again.
        if (answer === false) return history.forward();
        await answer;
        if (screenInHistory() !== "home") return;
      }
      leavingRef.current = false;
      show(next);
    };
    const listener = () => void onPopState();
    // Two very quick presses of Back can reach past the home page before the first is undone. The browser
    // then asks about leaving the app; if you stay, the step forward got lost and is still to be made.
    const afterAsking = () =>
      window.setTimeout(() => {
        if (screenInHistory() === "home" && screenRef.current !== "home" && !leavingRef.current) history.forward();
      }, 200);
    window.addEventListener("popstate", listener);
    window.addEventListener("beforeunload", afterAsking);
    return () => {
      window.removeEventListener("popstate", listener);
      window.removeEventListener("beforeunload", afterAsking);
    };
  }, [show]);

  return { screen, openInterview, goHome, backRef };
}
