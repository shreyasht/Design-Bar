import { useState } from "react";
import type { SessionKind } from "../../../entities/coding";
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

/** Interviews where you write code stop at Senior Engineering Manager, and leadership rounds start at Lead / Staff. */
const NOT_OFFERED: Partial<Record<SessionKind, TargetLevel>> = { coding: "director", "low-level-design": "director", leadership: "senior" };
const levelsFor = (kind: SessionKind) => (Object.keys(targetLevelLabels) as TargetLevel[]).filter((level) => level !== NOT_OFFERED[kind]);

type LevelDialogProps = {
  kind: SessionKind;
  /** What's about to start, such as the problem's name. */
  title: string;
  /** The level from Settings, ready to pick with Enter if it's offered. */
  usual: TargetLevel;
  interviewerName: string;
  onCancel: () => void;
  /** Starts the interview. */
  onPick: (level: TargetLevel) => Promise<void>;
};

/** Asked before every new interview. */
export function LevelDialog({ kind, title, usual, interviewerName, onCancel, onPick }: LevelDialogProps) {
  const [starting, setStarting] = useState(false);
  const levels = levelsFor(kind);
  const ready = levels.includes(usual) ? usual : usual === "senior" ? levels[0] : levels[levels.length - 1];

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
          {levels.map((level) => (
            <button key={level} type="button" autoFocus={level === ready} disabled={starting} onClick={() => void pick(level)}>
              <strong>{targetLevelLabels[level]}</strong>
              <span>
                {ROLES[level]}
                {level === usual ? " · your usual level" : ""}
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
