// What the AI partner writes: words, with code in ``` fences.

import type { PartnerMessage } from "../model/types";

export type ReplyPart = { code: boolean; text: string };

/** The reply in pieces. */
export function replyParts(reply: string): ReplyPart[] {
  return reply
    .split(/^[ \t]*```.*$\n?/m)
    .map((text, i) => ({ code: i % 2 === 1, text: i % 2 === 1 ? text.replace(/\n$/, "") : text.trim() }))
    .filter((p) => p.text.trim());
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
  return [
    "What they've asked their AI partner, newest last:",
    ...asked.map((m) => `- "${cut(m.text.replace(/\s+/g, " "), ASKED_CHARS)}"`),
    last.from === "partner" ? `Its answer to the last one:\n${cut(last.text, ANSWER_CHARS)}` : "It hasn't answered the last one yet.",
  ].join("\n");
}
