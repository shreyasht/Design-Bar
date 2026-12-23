import { Button } from "../../shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../shared/components/ui/dialog";
import { formatDuration } from "../../shared/utils/utils";
import type { RecordingDraft } from "../../shared/lib/storage/sessionDrafts";

type Props = {
  draft: RecordingDraft;
  onResume: () => void;
  onSave: () => void;
  onDiscard: () => void;
};

/** Shown when a canvas opens with a recording that didn't finish (refresh, crash, closed tab). */
export function UnfinishedRecordingDialog({ draft, onResume, onSave, onDiscard }: Props) {
  const pausedAtCrash = draft.pausedAtMs ? draft.savedAtMs - draft.pausedAtMs : 0;
  const recordedMs = Math.max(0, draft.savedAtMs - draft.startedAtMs - draft.totalPausedMs - pausedAtCrash);
  const savedAt = new Date(draft.savedAtMs).toLocaleString();
  return (
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent showClose={false}>
        <DialogHeader>
          <DialogTitle>Continue your interview?</DialogTitle>
          <DialogDescription>
            There&apos;s an interview recording here that didn&apos;t finish ({formatDuration(recordedMs)} recorded,
            last saved {savedAt}). You can carry on where you stopped, save it as it is, or throw it away.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              if (window.confirm("Throw away this unfinished recording? This can't be undone.")) onDiscard();
            }}
          >
            Discard
          </Button>
          <Button variant="outline" onClick={onSave}>
            Save as it is
          </Button>
          <Button onClick={onResume}>Resume</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
