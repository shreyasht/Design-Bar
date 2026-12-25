import { useState } from "react";
import { Plus } from "lucide-react";
import type { StoryNote } from "../../../entities/leadership";
import { Button } from "../../../shared/components/ui/button";

const BLANK: StoryNote = { situation: "", did: "", result: "" };

const PARTS: { key: keyof StoryNote; label: string; hint: string }[] = [
  { key: "situation", label: "Situation", hint: "When, who, what was at stake" },
  { key: "did", label: "What you did", hint: "Your part, not the team's" },
  { key: "result", label: "Result", hint: "How it ended, with a number" },
];

type NotesPaneProps = { initial: StoryNote[]; onChange: (notes: StoryNote[]) => void };

/** A few words to hold on to while you talk. */
export function NotesPane({ initial, onChange }: NotesPaneProps) {
  const [notes, setNotes] = useState<StoryNote[]>(initial.length ? initial : [BLANK]);

  function update(next: StoryNote[]) {
    setNotes(next);
    onChange(next);
  }

  return (
    <aside className="notes-pane" aria-label="Your notes">
      <h2>Your notes</h2>
      <p className="home-hint">Only you see these. Scores go by what you say.</p>
      {notes.map((note, i) => (
        <fieldset key={i}>
          <legend>Story {i + 1}</legend>
          {PARTS.map(({ key, label, hint }) => (
            <label key={key} className="field-label">
              {label}
              <textarea
                className="ui-textarea"
                rows={2}
                placeholder={hint}
                value={note[key]}
                onChange={(e) => update(notes.map((n, j) => (j === i ? { ...n, [key]: e.target.value } : n)))}
              />
            </label>
          ))}
        </fieldset>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={() => update([...notes, BLANK])}>
        <Plus size={14} aria-hidden="true" /> Another story
      </Button>
    </aside>
  );
}
