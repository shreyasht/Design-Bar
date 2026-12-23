import { FormEvent, useState } from "react";
import { Loader2 } from "lucide-react";
import { ErrorBanner } from "../../../shared/components/ErrorBanner";
import { Button } from "../../../shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../../shared/components/ui/dialog";

type PasteQuestionDialogProps = {
  onCancel: () => void;
  /** Sets the question up and opens it; rejects with a message to show. */
  onSubmit: (statement: string) => Promise<void>;
};

export function PasteQuestionDialog({ onCancel, onSubmit }: PasteQuestionDialogProps) {
  const [text, setText] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    setWorking(true);
    setError(undefined);
    try {
      await onSubmit(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't set the question up.");
      setWorking(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || working ? undefined : onCancel())}>
      <DialogContent>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <DialogHeader>
            <DialogTitle>Paste a question</DialogTitle>
            <DialogDescription>
              Any coding question works. Your AI tool reads it to prepare starter code and tests; the wording stays as you paste it.
            </DialogDescription>
            {error && <ErrorBanner message={error} />}
          </DialogHeader>
          <label className="field-label">
            The question, with its examples if it has any
            <textarea className="ui-textarea" rows={10} value={text} onChange={(e) => setText(e.target.value)} disabled={working} autoFocus />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={working}>
              Cancel
            </Button>
            <Button type="submit" disabled={working || !text.trim()}>
              {working ? (
                <>
                  <Loader2 size={14} className="spin" /> Reading it...
                </>
              ) : (
                "Set it up"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
