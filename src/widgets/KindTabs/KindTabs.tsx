import { useState } from "react";
import { SESSION_KIND_LABELS, type SessionKind } from "../../entities/coding";

const KIND_KEY = "solve-out-loud.home.kind";
const KINDS = Object.keys(SESSION_KIND_LABELS) as SessionKind[];

/** The kind of interview you looked at last, the same on every page that asks. */
export function useInterviewKind() {
  const [kind, setKind] = useState<SessionKind>(() => {
    const last = localStorage.getItem(KIND_KEY) as SessionKind;
    return last in SESSION_KIND_LABELS ? last : "system-design";
  });
  const chooseKind = (next: SessionKind) => {
    localStorage.setItem(KIND_KEY, next);
    setKind(next);
  };
  return [kind, chooseKind] as const;
}

export function KindTabs({ kind, onChoose }: { kind: SessionKind; onChoose: (kind: SessionKind) => void }) {
  return (
    <div className="kind-tabs" role="group" aria-label="Kind of interview">
      {KINDS.map((k) => (
        <button key={k} type="button" aria-pressed={kind === k} onClick={() => onChoose(k)}>
          {SESSION_KIND_LABELS[k]}
        </button>
      ))}
    </div>
  );
}
