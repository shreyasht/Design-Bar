import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { THEMES, themeOf } from "../../../entities/leadership";
import { Button } from "../../../shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../../shared/components/ui/dialog";
import { Input } from "../../../shared/components/ui/input";
import { deleteStory, readiness, saveStory, type BankStory } from "../lib/storyBank";

type StoryBankProps = {
  stories: BankStory[];
  onChange: (stories: BankStory[]) => void;
  /** Where they're kept, in words. */
  keptIn: string;
  /** The story that's open. The page holds it, since only one thing there may follow the Back button. */
  open: BankStory | undefined;
  setOpen: (story: BankStory | undefined) => void;
};

const blank = (): BankStory => ({ id: crypto.randomUUID(), title: "", themes: [], situation: "", did: "", result: "", date: new Date().toISOString() });

/** Your stories, the newest first, to read before an interview and to put into better words. */
export function StoryBank({ stories, onChange, keptIn, open, setOpen }: StoryBankProps) {
  const ready = THEMES.filter((t) => readiness(stories, t.id) === "ready").length;
  const newest = [...stories].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <section className="home-card">
      <div className="home-card-head">
        <h2>Story bank</h2>
        <Button variant="outline" onClick={() => setOpen(blank())}>
          <Plus size={15} aria-hidden="true" /> Write one down
        </Button>
      </div>
      <p className="home-hint">
        {ready} of {THEMES.length} themes have a story that holds up. Stories from a scored round are added here in your own words, {keptIn}.
      </p>
      {newest.length ? (
        <ul className="home-sessions stories">
          {newest.map((story) => (
            <li key={story.id}>
              <button type="button" className="home-session" onClick={() => setOpen(story)}>
                <span className="home-session-main">
                  <span className="home-session-title">{story.title}</span>
                  <span className="home-session-meta">{story.themes.map((id) => themeOf(id).title).join(" · ")}</span>
                  {story.fix ? <span className="home-session-verdict">Next time: {story.fix}</span> : null}
                </span>
                <span className={`home-session-score ${story.strength ? `home-session-score--${story.strength}` : ""}`}>
                  {story.strength ? `${story.strength}/5` : <span className="story-untold">Not told yet</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="home-empty">No stories yet. Do a round and have it scored, or write one down.</p>
      )}
      {open ? (
        <StoryDialog
          key={open.id}
          story={open}
          isNew={!stories.some((s) => s.id === open.id)}
          onClose={() => setOpen(undefined)}
          onSave={async (story) => {
            onChange(await saveStory(story));
            setOpen(undefined);
          }}
          onDelete={async () => {
            if (!window.confirm("Delete this story from your story bank?")) return;
            onChange(await deleteStory(open.id));
            setOpen(undefined);
          }}
        />
      ) : null}
    </section>
  );
}

type StoryDialogProps = {
  story: BankStory;
  isNew: boolean;
  onClose: () => void;
  onSave: (story: BankStory) => Promise<void>;
  onDelete: () => Promise<void>;
};

const PARTS = [
  { key: "situation", label: "Situation", missing: "You didn't say what was going on." },
  { key: "did", label: "What you did", missing: "You didn't say what you did yourself." },
  { key: "result", label: "Result", missing: "You didn't say how it ended." },
] as const;

function StoryDialog({ story, isNew, onClose, onSave, onDelete }: StoryDialogProps) {
  const [draft, setDraft] = useState(story);
  const complete = Boolean(draft.title.trim()) && draft.themes.length > 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (complete) void onSave({ ...draft, title: draft.title.trim(), ...(!isNew && { edited: true }) });
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="story-dialog">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{isNew ? "Write a story down" : "Your story"}</DialogTitle>
            <DialogDescription>
              {story.fix ? `Next time: ${story.fix}` : "A few words for each part are enough. Leave out real names."}
            </DialogDescription>
          </DialogHeader>
          <label className="field-label">
            Title
            <Input autoFocus={isNew} value={draft.title} placeholder="A few words you'll know it by" onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <div className="field-label" role="group" aria-label="Themes it answers">
            Themes it answers
            <div className="theme-chips">
              {THEMES.map(({ id, title }) => {
                const on = draft.themes.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setDraft({ ...draft, themes: on ? draft.themes.filter((t) => t !== id) : [...draft.themes, id] })}
                  >
                    {title}
                  </button>
                );
              })}
            </div>
          </div>
          {PARTS.map(({ key, label, missing }) => (
            <label key={key} className="field-label">
              {label}
              <textarea
                className="ui-textarea"
                rows={3}
                placeholder={story.sessionId ? missing : ""}
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          <DialogFooter>
            {isNew ? null : (
              <Button type="button" variant="ghost" className="story-delete" onClick={() => void onDelete()}>
                <Trash2 size={14} aria-hidden="true" /> Delete
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!complete}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
