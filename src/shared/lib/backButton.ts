// What the browser's Back button does when there's more to it than changing screens (src/app/useScreens.ts).

import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

/** Called when Back is pressed: false to stay, or a promise that's done when it's fine to leave. */
export type BackHandler = () => false | Promise<unknown>;

const openDialogs = () => document.querySelectorAll('.ui-dialog-content[data-state="open"]').length;

/**
 * Closes the dialog on top, the way Escape does. False if there was none, or if it
 * can't be closed without an answer.
 */
export function closeTopDialog(): boolean {
  const before = openDialogs();
  if (before === 0) return false;
  flushSync(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  return openDialogs() < before;
}

const onDialogStep = () => Boolean((history.state as { dialog?: boolean } | null)?.dialog);

/** On the home page an open dialog gets its own step in the history, so Back closes it instead of leaving the app. */
export function useBackClosesDialog(open: boolean) {
  const steppingBackRef = useRef(false);

  useEffect(() => {
    if (open) {
      history.pushState({ ...history.state, dialog: true }, "");
      const onPopState = () => {
        // A dialog that's busy stays open, so its step stays too.
        if (!onDialogStep() && !closeTopDialog()) history.forward();
      };
      window.addEventListener("popstate", onPopState);
      return () => window.removeEventListener("popstate", onPopState);
    }
    // Closed by its own button, or Forward and refresh led to the step of a dialog that's gone: step off it.
    const stepOff = () => {
      if (!onDialogStep()) steppingBackRef.current = false;
      else if (!steppingBackRef.current) {
        steppingBackRef.current = true;
        history.back();
      }
    };
    stepOff();
    window.addEventListener("popstate", stepOff);
    return () => window.removeEventListener("popstate", stepOff);
  }, [open]);
}
