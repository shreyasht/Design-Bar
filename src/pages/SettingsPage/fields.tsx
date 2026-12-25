import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Input } from "../../shared/components/ui/input";

type RowProps = { label: string; hint?: ReactNode; error?: string };

function Row({ label, hint, error, id, children }: RowProps & { id?: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row-text">
        <label htmlFor={id}>{label}</label>
        {hint ? <span className="settings-row-hint">{hint}</span> : null}
        {error ? <span className="settings-row-error">{error}</span> : null}
      </div>
      {children}
    </div>
  );
}

/** Settings that belong together, as one card. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      {title ? <h3>{title}</h3> : null}
      <div className="settings-rows">{children}</div>
    </section>
  );
}

/** A row that says something, or has a button of its own at the end. */
export function PlainRow({ children, ...row }: RowProps & { children?: ReactNode }) {
  return (
    <Row {...row}>
      <div className="settings-row-control">{children}</div>
    </Row>
  );
}

export function Switch({ on, onChange, ...row }: RowProps & { on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <Row {...row} id={id}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        className={`settings-switch ${on ? "settings-toggle--on" : ""}`}
        onClick={() => onChange(!on)}
      >
        <span className="settings-toggle-dot" />
      </button>
    </Row>
  );
}

export function Choice({ value, options, onChange, ...row }: RowProps & { value: string; options: [value: string, label: string][]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <Row {...row} id={id}>
      <select id={id} className="ui-input settings-row-control" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </Row>
  );
}

type TextProps = RowProps & {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  type?: "text" | "password";
};

/**
 * Saved when you're done typing: on Enter, on moving on, or when the page closes. Not on every
 * letter, or half a folder name would become the backup folder.
 */
function useDraft(value: string, commit: (draft: string) => string | void) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const latest = useRef({ draft, value, commit });
  latest.current = { draft, value, commit };
  const save = () => {
    if (latest.current.draft === latest.current.value) return;
    const kept = latest.current.commit(latest.current.draft);
    if (kept !== undefined) setDraft(kept);
  };
  useEffect(() => () => save(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: save,
    onKeyDown: (e: { key: string }) => {
      if (e.key === "Enter") save();
    },
  };
}

export function Text({ value, onChange, placeholder, maxLength, type = "text", ...row }: TextProps) {
  const id = useId();
  const field = useDraft(value, onChange);
  return (
    <Row {...row} id={id}>
      <Input {...field} id={id} type={type} placeholder={placeholder} maxLength={maxLength} spellCheck={false} className="settings-row-control" />
    </Row>
  );
}

type NumberProps = RowProps & {
  value: number;
  /** What a typed number becomes: rounded, kept within limits, or the default if it isn't one. */
  read: (typed: number) => number;
  onChange: (value: number) => void;
  unit: string;
  min: number;
  max: number;
  step: number;
};

export function NumberField({ value, read, onChange, unit, min, max, step, ...row }: NumberProps) {
  const id = useId();
  const field = useDraft(String(value), (draft) => {
    const next = read(draft.trim() === "" ? NaN : Number(draft));
    if (next !== value) onChange(next);
    return String(next);
  });
  return (
    <Row {...row} id={id}>
      <span className="settings-number">
        <Input {...field} id={id} type="number" min={min} max={max} step={step} />
        {unit}
      </span>
    </Row>
  );
}
