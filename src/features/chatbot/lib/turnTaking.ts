// Turn-taking rules for hands-free mode: when your answer counts as finished,
// and when Jarvis asks his question again after a long silence.

/** Words people trail off on mid-thought; ending on one means you're probably not done. */
const TRAILING_FILLER =
  /(?:^|[\s,])(?:um+|uh+|uhm+|erm*|er+|hmm+|mm+|ah+|and|so|but|or|like|because|cause|then|which|that|the|a|you know|i mean)[\s,.…-]*$/i;

/** True when the transcribed words end on a filler or a joining word ("um", "and", "so"). */
export function endsWithFiller(text: string): boolean {
  return TRAILING_FILLER.test(text.trim());
}

/** Join a held-back piece and the next one into one answer. */
export function joinAnswer(held: string, next: string): string {
  return [held.trim(), next.trim()].filter(Boolean).join(" ");
}

/** How long to wait for more after an answer that ends on a filler, before sending it anyway. */
export const FILLER_GRACE_MS = 4000;

/** Pauses between keys shorter than this still count as typing. */
export const TYPING_PAUSE_MS = 5000;

/** True while you're typing code: Jarvis neither re-asks nor speaks up then. */
export function isTyping(lastTypedAt: number | undefined, now = Date.now()): boolean {
  return lastTypedAt !== undefined && now - lastTypedAt < TYPING_PAUSE_MS;
}

export type ReaskInput = {
  /** Jarvis's latest message, if it's the last one in the chat. */
  lastAssistantText: string | undefined;
  /** How long the candidate has been quiet since Jarvis finished. */
  quietMs: number;
  /** Settings: silence before re-asking, in seconds; 0 turns it off. */
  idleSeconds: number;
  /** Jarvis already re-asked this question. */
  alreadyReasked: boolean;
};

/** Re-ask once, only after a question from Jarvis and a long enough silence. */
export function shouldReask({ lastAssistantText, quietMs, idleSeconds, alreadyReasked }: ReaskInput): boolean {
  if (!idleSeconds || alreadyReasked || !lastAssistantText) return false;
  if (!lastAssistantText.trim().endsWith("?") && !/\?["')\]]?\s*$/.test(lastAssistantText.trim())) return false;
  return quietMs >= idleSeconds * 1000;
}

/** What the interviewer is told when the candidate has gone quiet after a question. */
export const REASK_INSTRUCTION =
  "(The candidate has been quiet for a while after your last question. Ask that same question once more in " +
  "different, simpler words, in one or two short sentences. Don't answer it, don't add a hint or a new topic, " +
  "and don't mention the silence.)";

const THINKING_REQUEST =
  /\b(?:let me (?:think|take a (?:second|sec|moment|minute)|gather my thoughts)|give me (?:a|one) (?:second|sec|moment|minute|min)|hold on|hang on|i need (?:a (?:second|moment|minute)|some time|to think)|thinking time)\b/i;
/** "One second", "just a moment": only a request for time when said on its own. */
const SHORT_PAUSE = /^(?:\W*(?:ok(?:ay)?|um+|uh+|hmm+|so|right|sorry)\W*)*(?:just )?(?:a|one) (?:second|sec|moment|minute)(?: please)?\W*$/i;

/**
 * True when you're asking for time to think ("let me think", "give me a minute",
 * "hold on"), in a short remark or at the end of a longer one.
 */
export function asksForThinkingTime(text: string): boolean {
  const t = text.trim();
  if (SHORT_PAUSE.test(t)) return true;
  const match = THINKING_REQUEST.exec(t);
  if (!match) return false;
  const words = t.split(/\s+/).length;
  const tail = t.slice(match.index + match[0].length).split(/\s+/).filter(Boolean).length;
  return words <= 12 || tail <= 6;
}

const TAKE_YOUR_TIME = ["Sure, take your time.", "Of course, take your time.", "No rush, take your time."];
const CHECK_INS = [
  "No rush. Want to talk me through where your head's at?",
  "Take your time. Would it help to think out loud?",
  "Whenever you're ready. Want to share what you're weighing up?",
];

export function takeYourTimeLine(seed = Math.random()): string {
  return TAKE_YOUR_TIME[Math.floor(seed * TAKE_YOUR_TIME.length) % TAKE_YOUR_TIME.length];
}

export function checkInLine(seed = Math.random()): string {
  return CHECK_INS[Math.floor(seed * CHECK_INS.length) % CHECK_INS.length];
}
