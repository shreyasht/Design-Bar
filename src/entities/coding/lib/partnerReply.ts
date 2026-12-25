// What the AI partner writes back: words, code to look at in ``` fences, and what it wrote into the editor.

import { lineDiff } from "../../../shared/utils/lineDiff";
import type { PartnerMessage } from "../model/types";

export type ReplyPart = { code: boolean; text: string };

/** The reply in pieces. */
export function replyParts(reply: string): ReplyPart[] {
  return reply
    .split(/^[ \t]*```.*$\n?/m)
    .map((text, i) => ({ code: i % 2 === 1, text: i % 2 === 1 ? text.replace(/\n$/, "") : text.trim() }))
    .filter((p) => p.text.trim());
}

const saysSomething = (line: string) => /[\p{L}\p{N}]/u.test(line);

/** The lines it added to the code and took out of it with one answer. */
export function linesWritten({ wrote }: PartnerMessage): { added: string[]; removed: string[] } {
  const diffs = (wrote?.pieces ?? []).map((p) => lineDiff(p.was, p.now));
  return { added: diffs.flatMap((d) => d.added).filter(saysSomething), removed: diffs.flatMap((d) => d.removed).filter(saysSomething) };
}

export const PARTNER_MARK = " «AI»";

/** The code with a mark on the lines that stand as the partner wrote them, so the interviewer can tell whose is whose. */
export function markPartnerLines(code: string, messages: PartnerMessage[]): string {
  const theirs = new Set(messages.filter((m) => !m.wrote?.undone).flatMap((m) => linesWritten(m).added));
  if (!theirs.size) return code;
  const marked = code.split("\n").map((l) => (theirs.has(l.trim()) ? `${l}${PARTNER_MARK}` : l));
  return `${marked.join("\n")}\n\n(Lines that end in${PARTNER_MARK} stand as their AI partner wrote them. The mark isn't in the code. The rest is the candidate's own.)`;
}

/** How long the pieces are that Hobbs gets to read with every turn. */
const ASKED_CHARS = 300;
const ANSWER_CHARS = 1500;
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)} [...]` : text);

/** What passed between the candidate and their partner, for the interviewer: the last requests and the newest answer. */
export function partnerForInterviewer(messages: PartnerMessage[]): string {
  const asked = messages.filter((m) => m.from === "you").slice(-6);
  if (!asked.length) return "";
  const last = messages[messages.length - 1];
  const { added } = linesWritten(last);
  const wrote = last.wrote?.undone ? "\n(It wrote code, and they took it out again.)" : added.length ? `\n(It wrote this into the editor: ${added.join(" | ")})` : "";
  return [
    "What they've asked their AI partner, newest last:",
    ...asked.map((m) => `- "${cut(m.text.replace(/\s+/g, " "), ASKED_CHARS)}"`),
    last.from === "partner" ? `Its answer to the last one:\n${cut(`${last.text}${wrote}`, ANSWER_CHARS)}` : "It hasn't answered the last one yet.",
  ].join("\n");
}
