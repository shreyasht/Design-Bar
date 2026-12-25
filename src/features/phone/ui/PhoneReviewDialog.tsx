import { useEffect, useState } from "react";
import { ErrorBanner } from "../../../shared/components/ErrorBanner";
import { Button } from "../../../shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../../shared/components/ui/dialog";

type PhoneReview = { on: false } | { on: true; url: string; code: string };

type PhoneReviewDialogProps = {
  /** The disk backup, where the phone's scorecards are read from. */
  backupDir: string;
  backupEnabled: boolean;
  onClose: () => void;
};

/** Switches scorecards on your phone on or off, and says what to open there (server/phone-review.mjs). */
export function PhoneReviewDialog({ backupDir, backupEnabled, onClose }: PhoneReviewDialogProps) {
  const [state, setState] = useState<PhoneReview>();
  const [error, setError] = useState<string>();

  async function ask(body?: { on: boolean; dir?: string }) {
    setError(undefined);
    try {
      const response = await fetch("/api/phone", body && { method: "POST", body: JSON.stringify(body) });
      const reply = await response.json();
      if (!response.ok) throw new Error(reply.error);
      setState(reply as PhoneReview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't switch it.");
    }
  }

  useEffect(() => void ask(), []);

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scorecards on your phone</DialogTitle>
          <DialogDescription>
            Read your scorecards on a phone that's on the same Wi-Fi. It can't start interviews, use your AI plan, run code or change
            anything. Use it on Wi-Fi you trust: the connection isn't encrypted.
          </DialogDescription>
          {error && <ErrorBanner message={error} />}
        </DialogHeader>
        {state?.on ? (
          <ol className="phone-steps">
            <li>
              On your phone, open <strong className="phone-value">{state.url}</strong>
            </li>
            <li>
              Enter the code <strong className="phone-value phone-code">{state.code}</strong>
            </li>
          </ol>
        ) : null}
        {state?.on ? <p className="home-hint">It switches off when you stop Solve Out Loud, or here. Next time there's a new code.</p> : null}
        {backupEnabled ? null : (
          <p className="home-hint">Your phone reads the backup folder, and the backup is off. Turn it on in Settings to see new scorecards.</p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          {state ? (
            <Button type="button" onClick={() => void ask({ on: !state.on, dir: backupDir })}>{state.on ? "Switch off" : "Switch on"}</Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
