// Checks the judge's claims against the recording. A quote must really be there,
// and "never talked about X" must really be true. This is plain code, not a
// second opinion from an AI, so a made-up quote can't talk its way through.

import type { JudgeObservation } from "../../../entities/recording";
import { allLines, type Interview, type Line } from "./timeline";
import { bestMatch, words } from "./textMatch";

/** A claim as the judge writes it. */
export type RawObservation = { note?: unknown; line?: unknown; quote?: unknown; missing?: unknown };

/** Below this share of matching words, a quote counts as made up. */
const CLOSE_ENOUGH = 0.85;
/** Quotes shorter than this prove nothing, unless they're a whole line of the diagram or the code. */
const MIN_WORDS = 3;

export class EvidenceChecker {
  private lines: Line[];
  private saidOrDrawn: string;

  constructor(interview: Interview) {
    this.lines = allLines(interview);
    // Test results and the AI partner's answers aren't the candidate's words. Code runs words together ("isEmpty"), so those are split.
    const own = this.lines
      .filter((l) => l.source !== "interviewer" && l.source !== "tests" && l.source !== "partner")
      .flatMap((l) => words(l.source === "code" ? `${l.text} ${l.text.replace(/([a-z])([A-Z])/g, "$1 $2")}` : l.text));
    this.saidOrDrawn = ` ${own.join(" ")} `;
  }

  /**
   * Where a quote comes from, or undefined if nobody said or drew it. `excerpt` is what the
   * recording really says there, so a slip in the judge's copy (a lost "not") never gets through.
   */
  find(quote: string, ref?: string): { line: Line; excerpt: string } | undefined {
    // "first part ... last part" is checked piece by piece.
    const parts = quote.split(/\s*(?:\.{3}|…)\s*/).filter((p) => words(p).length > 0);
    const length = parts.reduce((n, p) => n + words(p).length, 0);
    const excerptFrom = (text: string): string | undefined => {
      if (parts.length === 0 || (length < MIN_WORDS && length !== words(text).length)) return undefined;
      const found = parts.map((p) => bestMatch(p, text));
      return found.every((f) => f.score >= CLOSE_ENOUGH) ? found.map((f) => f.excerpt).join(" … ") : undefined;
    };
    const cited = this.lines.findIndex((l) => l.ref === ref);
    if (cited >= 0) {
      const line = this.lines[cited];
      const next = this.lines[cited + 1];
      // The quote may be on the next line instead, or run on into it.
      const places: [Line, string][] = [[line, line.text], ...(next ? ([[next, next.text], [line, `${line.text} ${next.text}`]] as [Line, string][]) : [])];
      for (const [at, text] of places) {
        const excerpt = excerptFrom(text);
        if (excerpt) return { line: at, excerpt };
      }
    }
    // Right words, wrong line number: use the line where they really are.
    for (const line of this.lines) {
      const excerpt = excerptFrom(line.text);
      if (excerpt) return { line, excerpt };
    }
    return undefined;
  }

  /** True when the candidate never said or drew any of these terms ("rate limit" also finds "rate limiting"). */
  neverMentioned(terms: string[]): boolean {
    const wanted = terms.map((t) => words(t).join(" ")).filter((t) => t.length >= 2);
    return wanted.length > 0 && !wanted.some((t) => this.saidOrDrawn.includes(` ${t}`));
  }

  /** The claim with its proof attached, or undefined when it doesn't hold up. */
  check(raw: RawObservation): JudgeObservation | undefined {
    const note = typeof raw.note === "string" ? raw.note.trim() : "";
    if (!note) return undefined;
    if (typeof raw.quote === "string" && raw.quote.trim()) {
      const found = this.find(raw.quote, typeof raw.line === "string" ? raw.line : undefined);
      if (!found) return undefined;
      const { line, excerpt } = found;
      return { note, quote: excerpt, source: line.source, ...(line.atMs !== undefined && { atMs: line.atMs }) };
    }
    if (Array.isArray(raw.missing) && this.neverMentioned(raw.missing.filter((t) => typeof t === "string"))) return { note };
    return undefined;
  }
}
