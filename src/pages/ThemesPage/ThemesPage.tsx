import { useEffect, useState } from "react";
import { ChevronLeft, Shuffle } from "lucide-react";
import { useSettings } from "../../app/providers/SettingsProvider";
import { THEMES, THEME_GROUPS, themeOf, type Theme, type ThemeId } from "../../entities/leadership";
import { normalizeTargetLevel, type TargetLevel } from "../../entities/settings/model/types";
import { StoryBank, StrongStory, loadStories, readiness, type BankStory, type Readiness } from "../../features/leadership";
import { LevelDialog } from "../../features/settings";
import { Button } from "../../shared/components/ui/button";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";
import { useBackClosesDialog } from "../../shared/lib/backButton";
import { KindIcon } from "../../widgets/KindIcon";

const STATE: Record<Readiness, string> = {
  ready: "Story ready",
  weak: "Needs work",
  untold: "Not told yet",
  none: "No story yet",
};

type ThemesPageProps = {
  onGoHome: () => void;
  /** Starts a round on this theme, or a surprise round. */
  onStart: (theme: ThemeId | undefined, level: TargetLevel) => Promise<void>;
};

/** Where a leadership round is picked: the themes, what a strong story has, and the stories you have so far. */
export function ThemesPage({ onGoHome, onStart }: ThemesPageProps) {
  const { settings } = useSettings();
  const [stories, setStories] = useState<BankStory[]>([]);
  const [picked, setPicked] = useState<ThemeId | "surprise">();
  const [openStory, setOpenStory] = useState<BankStory>();
  useBackClosesDialog(Boolean(picked) || Boolean(openStory));
  const interviewer = settings.interviewerName || "Hobbs";
  const theme = picked === "surprise" ? undefined : picked;

  useEffect(() => {
    void loadStories().then(setStories);
  }, []);

  const card = ({ id, title, about, first }: Theme) => {
    const state = readiness(stories, id);
    return (
      <li key={id}>
        <button type="button" onClick={() => setPicked(id)}>
          <strong>{title}</strong>
          <span>{about}</span>
          <span className={`theme-state theme-state--${state}`}>
            {STATE[state]}
            {first && state === "none" ? " · start here" : ""}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="home-page" data-kind="leadership">
      <header className="home-header">
        <div className="home-title">
          <KindIcon kind="leadership" />
          <h1>Leadership round</h1>
          <p>Tell {interviewer} about things that really happened. Pick a theme, or be surprised.</p>
        </div>
        <div className="home-header-actions">
          <Button variant="outline" onClick={onGoHome}>
            <ChevronLeft size={15} /> Home
          </Button>
          <Button onClick={() => setPicked("surprise")}>
            <Shuffle size={15} /> Surprise me
          </Button>
        </div>
      </header>

      <section className="home-card">
        <h2>What a strong story has</h2>
        <StrongStory />
      </section>

      <section className="home-card">
        {THEME_GROUPS.map((group) => (
          <div key={group} className="theme-group">
            <h2>{group}</h2>
            <ul className="themes">{THEMES.filter((t) => t.group === group).map(card)}</ul>
          </div>
        ))}
      </section>

      <StoryBank
        stories={stories}
        onChange={setStories}
        open={openStory}
        setOpen={setOpenStory}
        keptIn={LOCAL_AI && settings.backupEnabled ? `and kept on this computer: in this browser and in ${settings.backupDir || "~/SolveOutLoud"}` : "and kept in this browser"}
      />

      {picked ? (
        <LevelDialog
          kind="leadership"
          title={theme ? themeOf(theme).title : "A surprise round over four themes"}
          usual={normalizeTargetLevel(settings.targetLevel)}
          interviewerName={interviewer}
          onCancel={() => setPicked(undefined)}
          onPick={(level) => onStart(theme, level)}
        />
      ) : null}
    </div>
  );
}
