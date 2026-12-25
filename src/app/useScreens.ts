import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionKind } from "../entities/coding";
import type { BackHandler } from "../shared/lib/backButton";

/** The page an interview is picked on: the numbered problems, or the themes of a leadership round. */
type ProblemList = `${SessionKind}-problems`;
type Page = "scores" | "interviews" | "settings";
export type Screen = "home" | Page | ProblemList | "editor" | Exclude<SessionKind, "system-design">;
type Interview = Exclude<Screen, "home" | Page | ProblemList>;
/** `steps`: how far this screen is from the home page. `over`: the interview Settings was opened from. */
type Step = { screen?: Screen; steps?: number; dialog?: boolean; over?: Interview } | null;

const screenInHistory = (): Screen => (history.state as Step)?.screen ?? "home";
const stepsFromHome = () => (history.state as Step)?.steps ?? (screenInHistory() === "home" ? 0 : 1);
const PAGES: Screen[] = ["home", "scores", "interviews", "settings"];
const isInterview = (screen: Screen): screen is Interview => !PAGES.includes(screen) && !screen.endsWith("-problems");
/** The interview that Settings, if that's the current step, was opened from. */
const settingsOver = () => (screenInHistory() === "settings" ? (history.state as Step)?.over : undefined);

/**
 * Which screen shows, kept in the browser's history so Back and Forward move between them.
 * An interview is one step after the page it was started on: home, or the list of problems. The steps have no address of their own:
 * after a refresh the same screen opens again, on the interview that was open last.
 *
 * Settings opened from an interview shows over it: the interview stays on the page and goes on, as `under`.
 */
export function useScreens() {
  const [screen, setScreen] = useState<Screen>(screenInHistory);
  const screenRef = useRef(screen);
  const [under, setUnder] = useState<Interview>();
  const underRef = useRef(under);
  const leavingRef = useRef(false);
  /** Set by the interview that's open: what the browser's Back button does there. */
  const backRef = useRef<BackHandler>();

  const show = useCallback((next: Screen, over?: Interview) => {
    screenRef.current = next;
    setScreen(next);
    underRef.current = over;
    setUnder(over);
  }, []);

  const open = useCallback(
    (next: Screen) => {
      const over = next === "settings" && isInterview(screenRef.current) ? screenRef.current : undefined;
      const step: Step = { screen: next, steps: stepsFromHome() + 1, over };
      // Opened from a dialog, such as a scorecard: the screen takes that dialog's step.
      if (history.state?.dialog) history.replaceState(step, "");
      else history.pushState(step, "");
      show(next, over);
    },
    [show],
  );
  const openInterview = useCallback((next: Interview) => open(next), [open]);
  const openPage = useCallback((next: Page) => open(next), [open]);
  const openProblems = useCallback((kind: SessionKind) => open(`${kind}-problems`), [open]);

  /** From any page to the one before it. */
  const goBack = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    history.back();
  }, []);

  /** From any page, or an interview that's ready to be left. */
  const goHome = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    history.go(-stepsFromHome());
  }, []);

  useEffect(() => {
    const onPopState = async () => {
      const next = screenInHistory();
      if (next === screenRef.current) return;
      const interview = isInterview(screenRef.current) ? screenRef.current : underRef.current;
      const over = settingsOver();
      // To Settings and back, the interview stays open. Every other way out of it asks first.
      const stays = next === interview || over === interview;
      if (interview && !stays && !leavingRef.current) {
        const answer = backRef.current?.() ?? true;
        // Back has already happened by now, so staying means going forward again.
        if (answer === false) return history.forward();
        await answer;
        if (screenInHistory() !== next) return;
      }
      leavingRef.current = false;
      show(next, stays ? over : undefined);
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

  return { screen, under, openInterview, openProblems, openPage, goBack, goHome, backRef };
}
