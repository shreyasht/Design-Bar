import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import type { SessionKind } from "../../../entities/coding";
import { personalityLabels, type PersonalityPick } from "../../../entities/personality";
import { normalizeTargetLevel, targetLevelLabels, type Settings, type TargetLevel } from "../../../entities/settings/model/types";
import { Button } from "../../../shared/components/ui/button";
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

const INTERVIEWERS: [PersonalityPick, string, string][] = [
  ["surprise", "Surprise me", "You find out who it was on your scorecard"],
  ["warm", personalityLabels.warm, "Friendly and patient, but gives nothing away"],
  ["rushed", personalityLabels.rushed, "Watches the clock and cuts long answers short"],
  ["skeptical", personalityLabels.skeptical, "Doubts every choice until you back it up"],
  ["quiet", personalityLabels.quiet, "Says little, so you can't tell how it's going"],
];

/** Starts the interview. There's nobody to pick when the interviewer is switched off in Settings. */
export type PickSetup = (level: TargetLevel, personality?: PersonalityPick) => Promise<void>;

type LevelDialogProps = {
  kind: SessionKind;
  /** What's about to start, such as the problem's name. */
  title: string;
  /** For the usual level, which is ready to pick with Enter if it's offered, and the interviewer's name. */
  settings: Settings;
  onCancel: () => void;
  onPick: PickSetup;
};

/** Asked before every new interview: the level, then who interviews you. */
export function LevelDialog({ kind, title, settings, onCancel, onPick }: LevelDialogProps) {
  const [starting, setStarting] = useState(false);
  const [level, setLevel] = useState<TargetLevel>();
  const interviewerName = settings.interviewerName || "Hobbs";
  const usual = normalizeTargetLevel(settings.targetLevel);
  const levels = levelsFor(kind);
  const ready = level ?? (levels.includes(usual) ? usual : usual === "senior" ? levels[0] : levels[levels.length - 1]);
  const [pickingInterviewer, setPickingInterviewer] = useState(false);

  async function start(...setup: Parameters<PickSetup>) {
    setStarting(true);
    try {
      await onPick(...setup);
    } finally {
      setStarting(false);
    }
  }

  function pickLevel(picked: TargetLevel) {
    if (!settings.enableChatbot) return void start(picked);
    setLevel(picked);
    setPickingInterviewer(true);
  }

  return (
    <Dialog open onOpenChange={(open) => (open || starting ? undefined : onCancel())}>
      <DialogContent>
        {level && pickingInterviewer ? (
          <>
            <DialogHeader>
              <DialogTitle>Who should interview you?</DialogTitle>
              <DialogDescription>
                {title}, {targetLevelLabels[level]}. It&apos;s always {interviewerName}, in a different mood. The judge scores you the same way whoever you get.
              </DialogDescription>
            </DialogHeader>
            <div className="level-choices">
              {INTERVIEWERS.map(([pick, name, about]) => (
                <button key={pick} type="button" autoFocus={pick === "surprise"} disabled={starting} onClick={() => void start(level, pick)}>
                  <strong>{name}</strong>
                  <span>{about}</span>
                </button>
              ))}
            </div>
            <Button type="button" variant="ghost" className="level-back" disabled={starting} onClick={() => setPickingInterviewer(false)}>
              <ChevronLeft size={15} /> Change level
            </Button>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>What level are you interviewing for?</DialogTitle>
              <DialogDescription>
                {title}. {interviewerName}&apos;s questions and your scores go by the level you pick.
              </DialogDescription>
            </DialogHeader>
            <div className="level-choices">
              {levels.map((l) => (
                <button key={l} type="button" autoFocus={l === ready} onClick={() => pickLevel(l)} disabled={starting}>
                  <strong>{targetLevelLabels[l]}</strong>
                  <span>
                    {ROLES[l]}
                    {l === usual ? " · your usual level" : ""}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
