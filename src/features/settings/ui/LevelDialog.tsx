import { useState } from "react";
import { targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../../shared/components/ui/dialog";

const ROLES: Record<TargetLevel, string> = {
  senior: "Owns a part of the system",
  staff: "Leads the hardest technical work in a team",
  "senior-staff": "Sets technical direction across teams",
  em: "Leads a team and what it delivers",
  "senior-em": "Leads several teams",
  director: "Leads an organization through its managers",
};

type LevelDialogProps = {
  /** What's about to start, such as the problem's name. */
  title: string;
  /** The level from Settings, ready to pick with Enter. */
  usual: TargetLevel;
  interviewerName: string;
  onCancel: () => void;
  /** Starts the interview. */
  onPick: (level: TargetLevel) => Promise<void>;
};

/** Asked before every new interview. */
export function LevelDialog({ title, usual, interviewerName, onCancel, onPick }: LevelDialogProps) {
  const [starting, setStarting] = useState(false);

  async function pick(level: TargetLevel) {
    setStarting(true);
    try {
      await onPick(level);
    } finally {
      setStarting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || starting ? undefined : onCancel())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>What level are you interviewing for?</DialogTitle>
          <DialogDescription>
            {title}. {interviewerName}&apos;s questions and your scores go by the level you pick.
          </DialogDescription>
        </DialogHeader>
        <div className="level-choices">
          {(Object.keys(targetLevelLabels) as TargetLevel[]).map((level) => (
            <button key={level} type="button" autoFocus={level === usual} disabled={starting} onClick={() => void pick(level)}>
              <strong>{targetLevelLabels[level]}</strong>
              <span>{ROLES[level]}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
