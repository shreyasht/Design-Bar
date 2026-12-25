import { useEffect, useState } from "react";
import { ClipboardPaste, List, Plus, Settings, Shuffle } from "lucide-react";
import { Button } from "../../shared/components/ui/button";
import { LevelDialog, type PickSetup } from "../../features/settings";
import { useSettings } from "../../app/providers/SettingsProvider";
import type { CodingProblem, SessionKind } from "../../entities/coding";
import { loadInterviews } from "../../processes/interview";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import { useBackClosesDialog } from "../../shared/lib/backButton";
import { keepOldAudioOnDisk } from "../../shared/lib/storage/browserStorage";
import { restoreFromBackup, restoredText } from "../../shared/lib/storage/restoreBackup";
import { isManagerLevel } from "../../entities/settings/model/types";
import { QUESTIONS } from "../../features/questions";
import { THEMES } from "../../entities/leadership";
import { PROBLEMS, PasteQuestionDialog, setUpPasted } from "../../features/coding";
import { KindIcon } from "../../widgets/KindIcon";
import { useInterviewKind } from "../../widgets/KindTabs";

export const NEW_INTERVIEW_PREFIX = "New interview";

type Props = {
  onOpenScores: () => void;
  onOpenInterviews: () => void;
  onOpenSettings: () => void;
  /** Start a system design interview without a question yet. */
  onNewSession: PickSetup;
  /** Open the list of problems of this kind. */
  onBrowseProblems: (kind: SessionKind) => void;
  /** Start a coding or low-level design interview on this problem. */
  onStartCoding: (problem: CodingProblem, ...setup: Parameters<PickSetup>) => Promise<void>;
  /** Start a leadership round over several themes. */
  onSurpriseRound: PickSetup;
};

/** Start page: pick a kind of interview and a problem. Nothing else, so nothing pulls you away from it. */
export function HomePage({ onOpenScores, onOpenInterviews, onOpenSettings, onNewSession, onBrowseProblems, onStartCoding, onSurpriseRound }: Props) {
  const { settings } = useSettings();
  const [kind, chooseKind] = useInterviewKind();
  const [pasting, setPasting] = useState(false);
  /** Picked, and waiting for its level and interviewer. */
  const [starting, setStarting] = useState<{ title: string; start: PickSetup }>();
  const [restoreNote, setRestoreNote] = useState<string>();
  useBackClosesDialog(pasting || Boolean(starting));

  // A fresh browser (or cleared site data): bring interviews back from the disk backup.
  useEffect(() => {
    if (!LOCAL_AI || !settings.backupEnabled) return;
    void window.canvasAPI
      .list()
      .then(async ({ canvases }) => {
        if (canvases.length > 0) return;
        const result = await restoreFromBackup();
        if (result.restored > 0) setRestoreNote(restoredText(result));
      })
      // No backup to read: nothing to say here. Settings has a button that says what's wrong.
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A little after the page shows, so it doesn't slow that down. Stops when you go on to an interview.
  useEffect(() => {
    const leaving = new AbortController();
    const timer = setTimeout(() => {
      keepOldAudioOnDisk(leaving.signal).catch((err) => console.warn("Could not move old audio to the backup folder:", err));
    }, 3000);
    return () => {
      clearTimeout(timer);
      leaving.abort();
    };
  }, [settings.backupDir, settings.backupEnabled]);

  function startCoding(problem: CodingProblem) {
    setStarting({ title: problem.title, start: (...setup) => onStartCoding(problem, ...setup) });
  }

  /** A problem you haven't done yet, or any once you've done them all. Managers don't get the hard ones. */
  function surpriseMe() {
    const start: PickSetup = async (level, personality) => {
      const done = new Set((await loadInterviews()).coding.rows.map((r) => r.title));
      const fair = PROBLEMS.filter((p) => !isManagerLevel(level) || p.difficulty !== "Hard");
      const left = fair.filter((p) => !done.has(p.title));
      const from = left.length ? left : fair;
      return onStartCoding(from[Math.floor(Math.random() * from.length)], level, personality);
    };
    setStarting({ title: "A surprise problem", start });
  }

  return (
    <div className="home-page" data-kind={kind}>
      <header className="home-header">
        <div>
          <h1>Solve Out Loud</h1>
          <p>Interview practice, graded for the level you pick.</p>
        </div>
        <div className="home-header-actions">
          <Button variant="ghost" onClick={onOpenScores}>
            Scores
          </Button>
          <Button variant="ghost" onClick={onOpenInterviews}>
            Past interviews
          </Button>
          <Button variant="outline" size="icon" onClick={onOpenSettings} aria-label="Settings" title="Settings">
            <Settings size={16} />
          </Button>
        </div>
      </header>

      {restoreNote ? <p className="home-hint">{restoreNote}</p> : null}

      <div className="home-kinds" role="group" aria-label="Kind of interview">
        <button type="button" data-kind="system-design" aria-pressed={kind === "system-design"} onClick={() => chooseKind("system-design")}>
          <KindIcon kind="system-design" />
          <span>
            <strong>System design</strong>
            Draw and defend a design with {settings.interviewerName || "Hobbs"}
          </span>
        </button>
        <button type="button" data-kind="coding" aria-pressed={kind === "coding"} onClick={() => chooseKind("coding")}>
          <KindIcon kind="coding" />
          <span>
            <strong>Coding</strong>
            Solve a problem in Java while {settings.interviewerName || "Hobbs"} watches and asks
          </span>
        </button>
        <button type="button" data-kind="low-level-design" aria-pressed={kind === "low-level-design"} onClick={() => chooseKind("low-level-design")}>
          <KindIcon kind="low-level-design" />
          <span>
            <strong>Low-level design</strong>
            Design the classes, build them in Java with an AI partner, then take a change
          </span>
        </button>
        <button type="button" data-kind="leadership" aria-pressed={kind === "leadership"} onClick={() => chooseKind("leadership")}>
          <KindIcon kind="leadership" />
          <span>
            <strong>Leadership</strong>
            Tell real stories about people and hard calls, and hold up when {settings.interviewerName || "Hobbs"} digs in
          </span>
        </button>
      </div>

      {kind === "coding" ? (
        <section className="home-card">
          <div className="home-card-head">
            <h2>Start a coding interview</h2>
            <Button variant="outline" onClick={() => setPasting(true)}>
              <ClipboardPaste size={15} /> Paste your own question
            </Button>
            <Button variant="outline" onClick={surpriseMe}>
              <Shuffle size={15} /> Surprise me
            </Button>
            <Button onClick={() => onBrowseProblems(kind)}>
              <List size={16} /> Browse problems
            </Button>
          </div>
          <p className="home-hint">Pick from {PROBLEMS.length} problems, or paste a question of your own.</p>
        </section>
      ) : kind === "low-level-design" ? (
        <section className="home-card">
          <div className="home-card-head">
            <h2>Start a low-level design interview</h2>
            <Button onClick={() => onBrowseProblems(kind)}>
              <List size={16} /> Browse problems
            </Button>
          </div>
          <p className="home-hint">You decide which classes there are. The tests only use one of them, and partway through the requirements change.{settings.enableAiPartner ? " Your AI partner asks questions and writes the code you guide it to, but leaves the design to you." : ""}</p>
        </section>
      ) : kind === "leadership" ? (
        <section className="home-card">
          <div className="home-card-head">
            <h2>Start a leadership round</h2>
            <Button variant="outline" onClick={() => setStarting({ title: "A surprise round", start: onSurpriseRound })}>
              <Shuffle size={15} /> Surprise me
            </Button>
            <Button onClick={() => onBrowseProblems(kind)}>
              <List size={16} /> Themes and story bank
            </Button>
          </div>
          <p className="home-hint">Pick one of {THEMES.length} themes, or get a surprise round over four. The story bank keeps your stories and shows which themes still need one.</p>
        </section>
      ) : (
        <section className="home-card">
          <div className="home-card-head">
            <h2>Start a system design interview</h2>
            <Button variant="outline" onClick={() => setStarting({ title: "A new interview", start: onNewSession })}>
              <Plus size={16} /> New interview
            </Button>
            <Button onClick={() => onBrowseProblems(kind)}>
              <List size={16} /> Browse problems
            </Button>
          </div>
          <p className="home-hint">Pick from {QUESTIONS.length} problems, or use New interview to get a fresh question.</p>
        </section>
      )}

      {pasting ? (
        <PasteQuestionDialog
          onCancel={() => setPasting(false)}
          onSubmit={async (statement) => {
            startCoding(await setUpPasted(settings.openRouterApiKey, settings.fastModel, statement));
            setPasting(false);
          }}
        />
      ) : null}

      {starting ? (
        <LevelDialog
          kind={kind}
          title={starting.title}
          settings={settings}
          onCancel={() => setStarting(undefined)}
          onPick={starting.start}
        />
      ) : null}
    </div>
  );
}
