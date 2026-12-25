// The one line each point gets on the scorecard. The judge writes a short one;
// scorecards saved before that only have the long text, so theirs is its first sentence.

const LONGEST = 90;

/** The first sentence, cut at a word if even that is too long to take in at a glance. */
export function shortLine(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  // A full stop ends the sentence only before a capital, so "99.9%" and "e.g. Redis" don't.
  const first = line.match(/^(?:e\.g\.|i\.e\.|vs\.|[^.!?]|[.!?](?!["”']?(?:\s+["“']?[A-Z]|$)))*[.!?]?["”']?/)![0];
  if (first.length <= LONGEST) return first;
  return `${first.slice(0, first.lastIndexOf(" ", LONGEST)).replace(/[\s,;:]+$/, "")}…`;
}

/** The verdict as a headline ("Leans hire at Engineering Manager") and the reason that follows it. */
export function splitVerdict(verdict: string, level = ""): { headline: string; reason: string } {
  const outcome = verdict.match(/^(?:strong hire|hire|leans hire|leans no hire|no hire) at /i)?.[0] ?? "";
  const named = level && outcome && verdict.slice(outcome.length).toLowerCase().startsWith(level.toLowerCase());
  const end = named ? outcome.length + level.length : verdict.indexOf(":");
  if (end < 0) return { headline: verdict, reason: "" };
  const reason = verdict.slice(end).replace(/^[\s:;,.–—-]+/, "");
  return { headline: verdict.slice(0, end), reason: reason.charAt(0).toUpperCase() + reason.slice(1) };
}
