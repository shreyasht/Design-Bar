// One hands-free turn, from your first word to Hobbs's reply.
//
// Hobbs gets a head start: at every short pause your words are transcribed, and
// if you look finished he prepares his reply in silence. He only speaks once
// you've been quiet for the pause you set. If you go on before he's heard, the
// prepared reply is thrown away and your words are joined, so nothing is lost.
//
// Talking over him stops his voice at once. Then your words are checked: a
// cough, "mm-hmm" or his own echo lets him go on where he stopped, anything
// else is your turn.

import { PAUSE_MS } from "../../../shared/lib/audio/ConversationListener";
import { FILLER_GRACE_MS, asksForThinkingTime, endsWithFiller, headStartMs, isEcho, isJustListening, joinAnswer } from "./turnTaking";

/** A reply that's being written and voiced, but not yet heard or shown. */
export type PreparedReply = {
  /** Your turn is over: show your words and let the reply be heard. */
  send: () => void;
  /** Undo it. After send(), this also takes your words back out of the chat. */
  cancel: () => void;
  /** Sent, but nothing of it has been heard or shown yet. */
  isPending: () => boolean;
};

export type VoiceTurnOptions = {
  transcribe: (wav: Blob, signal: AbortSignal) => Promise<string>;
  prepareReply: (text: string) => PreparedReply;
  /** "Let me think": Hobbs says so and stays quiet. */
  giveTime: (text: string) => void;
  voice: {
    isSpeaking: () => boolean;
    pause: () => void;
    resume: () => void;
    /** What he has said so far in this reply. */
    said: () => string;
    /** He's on his last words, so talking is answering him. */
    isNearlyDone: () => boolean;
    /** You took over: drop the rest of what he was saying. */
    cutOff: () => void;
  };
  listener: { endPiece: () => void; falseAlarm: () => void };
  /** Quiet time after your last word before Hobbs may speak. */
  pauseMs: () => number;
  onError: (err: unknown) => void;
};

export class VoiceTurn {
  /** Words of this answer so far, by piece of audio. */
  private pieces = new Map<number, string>();
  /** An answer that was sent and taken back, because you went on. */
  private before = "";
  private talking = false;
  /** When your last word ended. */
  private quietAt = 0;
  private transcribing = new Map<number, AbortController>();
  private prepared?: { text: string; reply: PreparedReply };
  private sent?: { text: string; reply: PreparedReply };
  private thrownAway = 0;
  /** Hobbs was stopped mid-reply, or before his first word, while your words are checked. */
  private over: "speaking" | "waiting" | null = null;
  private nearlyDone = false;
  private headStart?: ReturnType<typeof setTimeout>;
  private end?: ReturnType<typeof setTimeout>;

  private options: VoiceTurnOptions;

  constructor(options: VoiceTurnOptions) {
    this.options = options;
  }

  /** Everything you've said in this answer so far. */
  private get text(): string {
    return [...this.pieces.keys()].sort((a, b) => a - b).reduce((all, id) => joinAnswer(all, this.pieces.get(id)!), this.before);
  }

  /** You're talking, or something you said is still being worked on. */
  get isBusy(): boolean {
    return this.talking || this.transcribing.size > 0 || Boolean(this.text) || Boolean(this.over) || this.isReplyPending;
  }

  /** Your answer was sent, but Hobbs hasn't been heard yet, so you can still go on. */
  get isReplyPending(): boolean {
    return Boolean(this.sent?.reply.isPending());
  }

  /** When you said your last word (Date.now()). */
  get quietSince(): number {
    return this.quietAt;
  }

  get isTranscribing(): boolean {
    return this.transcribing.size > 0;
  }

  speechStarted(): void {
    this.talking = true;
    this.clearTimers();
    if (this.over) return;
    const { voice } = this.options;
    if (this.isReplyPending) this.over = "waiting";
    else if (voice.isSpeaking()) this.over = "speaking";
    if (this.over) {
      this.nearlyDone = voice.isNearlyDone();
      voice.pause();
    }
  }

  /** The microphone was muted while you were talking. What came before still counts. */
  micCutOff(): void {
    this.talking = false;
    if (this.transcribing.size) return;
    if (this.over) this.letHimGoOn();
    this.schedule();
  }

  paused(pieceId: number, wav: Blob): void {
    this.talking = false;
    const quietAt = Date.now() - PAUSE_MS;
    // The same piece again, only longer: the earlier transcript is out of date.
    this.transcribing.get(pieceId)?.abort();
    const controller = new AbortController();
    this.transcribing.set(pieceId, controller);
    this.options
      .transcribe(wav, controller.signal)
      .then((text) => this.transcribed(pieceId, controller, text, quietAt))
      .catch((err) => {
        if (this.transcribing.get(pieceId) !== controller) return;
        this.options.onError(err);
        this.transcribed(pieceId, controller, "", quietAt);
      });
  }

  /** Forget the turn. Returns the words that weren't sent yet. */
  reset(): string {
    const { text } = this;
    this.clearTimers();
    for (const controller of this.transcribing.values()) controller.abort();
    this.transcribing.clear();
    this.prepared?.reply.cancel();
    this.prepared = undefined;
    this.sent = undefined;
    this.clearAnswer();
    this.talking = false;
    if (this.over) this.options.voice.resume();
    this.over = null;
    return text;
  }

  private transcribed(pieceId: number, controller: AbortController, raw: string, quietAt: number): void {
    if (this.transcribing.get(pieceId) !== controller) return;
    this.transcribing.delete(pieceId);
    // Whisper sometimes "hears" noise as a lone letter.
    const text = raw.replace(/[^\p{L}\p{N}]/gu, "").length < 2 ? "" : raw.trim();
    if (this.over) {
      if (this.isNothing(text)) {
        // Still talking? Then the next pause tells more.
        if (this.talking || this.transcribing.size) return;
        this.options.listener.endPiece();
        this.letHimGoOn();
        this.schedule();
        return;
      }
      this.takeOver();
    }
    if (text && text !== this.pieces.get(pieceId)) {
      this.pieces.set(pieceId, text);
      this.quietAt = quietAt;
    }
    if (!this.talking) this.schedule();
  }

  /** Not a reason to stop him: noise, "mm-hmm" or his own voice. */
  private isNothing(text: string): boolean {
    if (!text) return true;
    if (this.over === "speaking" && isEcho(text, this.options.voice.said())) return true;
    return isJustListening(text) && !this.nearlyDone;
  }

  private letHimGoOn(): void {
    if (this.over === "speaking") this.options.listener.falseAlarm();
    this.over = null;
    this.options.voice.resume();
  }

  private takeOver(): void {
    if (this.over === "waiting" && this.sent?.reply.isPending()) {
      // You weren't done: put the answer back together.
      this.before = this.sent.text;
      this.sent.reply.cancel();
      this.thrownAway++;
    } else {
      this.options.voice.cutOff();
    }
    this.sent = undefined;
    this.over = null;
  }

  private schedule(): void {
    this.clearTimers();
    if (this.talking || this.transcribing.size) return;
    const { text } = this;
    if (this.prepared && this.prepared.text !== text) {
      this.prepared.reply.cancel();
      this.prepared = undefined;
      this.thrownAway++;
    }
    if (!text) {
      this.options.listener.endPiece();
      return;
    }
    const thinking = asksForThinkingTime(text);
    // Trailing "um", "and", "so": you're probably mid-thought, so he waits a bit longer.
    const extra = endsWithFiller(text) && !thinking ? FILLER_GRACE_MS : 0;
    const sinceQuiet = Date.now() - this.quietAt;
    const endIn = this.options.pauseMs() + extra - sinceQuiet;
    if (!thinking && !this.prepared) {
      const startIn = headStartMs(text, this.thrownAway) + extra - sinceQuiet;
      if (startIn < endIn) this.headStart = setTimeout(() => this.prepare(text), Math.max(0, startIn));
    }
    this.end = setTimeout(() => this.finish(text), Math.max(0, endIn));
  }

  private prepare(text: string): PreparedReply {
    this.prepared ??= { text, reply: this.options.prepareReply(text) };
    return this.prepared.reply;
  }

  private finish(text: string): void {
    this.clearTimers();
    this.options.listener.endPiece();
    if (asksForThinkingTime(text)) {
      this.clearAnswer();
      this.sent = undefined;
      this.options.giveTime(text);
      return;
    }
    const reply = this.prepare(text);
    this.prepared = undefined;
    this.sent = { text, reply };
    this.clearAnswer();
    reply.send();
  }

  private clearAnswer(): void {
    this.pieces.clear();
    this.before = "";
    this.thrownAway = 0;
  }

  private clearTimers(): void {
    clearTimeout(this.headStart);
    clearTimeout(this.end);
  }
}
