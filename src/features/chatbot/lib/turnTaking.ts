// Turn-taking rules for hands-free mode: when your answer counts as finished,
// and when Hobbs asks his question again after a long silence.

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

/**
 * How long you've been quiet before Hobbs starts preparing a reply in silence. He never speaks
 * before your own pause setting is up; this is only the head start. If you go on, the prepared
 * reply is thrown away, so after a few of those in one answer he waits longer before trying again.
 */
export function headStartMs(text: string, thrownAway: number): number {
  if (thrownAway >= 4) return Infinity;
  if (thrownAway >= 2) return 1500;
  return /[.?!]["')\]]*$/.test(text.trim()) && !/\.\.\.$/.test(text.trim()) ? 700 : 1200;
}

const wordsOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}'\s]/gu, " ").split(/\s+/).filter(Boolean);

const LISTENING_SOUND = /^(?:mm+|mhm+|hmm+|m+hm+|uh huh|uh-huh|ah+|oh|yeah|yep|yes|ok|okay|right|sure|got it|i see|makes sense|cool)$/;

/** "Mm-hmm", "okay", "yeah": you're following along, not taking over. */
export function isJustListening(text: string): boolean {
  const parts = text.toLowerCase().split(/[,.!…]+/).map((p) => p.replace(/[^a-z\s-]/g, "").replace(/-/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  return parts.length > 0 && parts.length <= 2 && parts.every((p) => LISTENING_SOUND.test(p) || LISTENING_SOUND.test(p.replace(/ /g, "")));
}

/** The microphone picked up Hobbs himself: the same words, in the same order, as he just said. */
export function isEcho(text: string, said: string): boolean {
  const heard = wordsOf(text);
  const spoken = wordsOf(said);
  if (!heard.length || !spoken.length) return false;
  // How many of the heard words appear in order in what he said.
  let row = new Array<number>(spoken.length + 1).fill(0);
  for (const word of heard) {
    const next = new Array<number>(spoken.length + 1).fill(0);
    for (let j = 1; j <= spoken.length; j++) {
      next[j] = word === spoken[j - 1] ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]);
    }
    row = next;
  }
  return row[spoken.length] / heard.length >= (heard.length < 4 ? 1 : 0.8);
}

/** Pauses between keys shorter than this still count as typing. */
export const TYPING_PAUSE_MS = 5000;

/** True while you're typing code: Hobbs neither re-asks nor speaks up then. */
export function isTyping(lastTypedAt: number | undefined, now = Date.now()): boolean {
  return lastTypedAt !== undefined && now - lastTypedAt < TYPING_PAUSE_MS;
}

export type ReaskInput = {
  /** Hobbs's latest message, if it's the last one in the chat. */
  lastAssistantText: string | undefined;
  /** How long the candidate has been quiet since Hobbs finished. */
  quietMs: number;
  /** Settings: silence before re-asking, in seconds; 0 turns it off. */
  idleSeconds: number;
  /** Hobbs already re-asked this question. */
  alreadyReasked: boolean;
};

/** Re-ask once, only after a question from Hobbs and a long enough silence. */
export function shouldReask({ lastAssistantText, quietMs, idleSeconds, alreadyReasked }: ReaskInput): boolean {
  if (!idleSeconds || alreadyReasked || !lastAssistantText) return false;
  if (!lastAssistantText.trim().endsWith("?") && !/\?["')\]]?\s*$/.test(lastAssistantText.trim())) return false;
  return quietMs >= idleSeconds * 1000;
}

/** What the interviewer is told when the candidate has gone quiet after a question. */
export const REASK_INSTRUCTION =
  "(The candidate has been quiet for a while after your last question. Ask that same question once more in " +
  "different, simpler words, in one or two short sentences. Keep the name of any part you asked " +
  "about. Don't answer it, don't add a hint or a new topic, and don't mention the silence.)";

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

/** One of the lines above, which leaves the question you're thinking about open. */
export function isCheckIn(text: string): boolean {
  return CHECK_INS.includes(text);
}
