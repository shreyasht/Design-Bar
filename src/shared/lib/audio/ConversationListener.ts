// Hands-free listening for conversation mode: the mic stays open, a simple
// energy-based voice activity detector finds where you start and stop talking,
// and at every short pause the words since the last cut are handed over as a
// small 16 kHz WAV file. It only finds the pauses; VoiceTurn decides what they mean.
// No extra libraries; echo cancellation and noise suppression come from the browser.

import { ensureSharedCtx } from "./pcmCapture";
import { encodeWav } from "./mergeAudio";

export type ConversationListenerOptions = {
  /** You started talking, or went on after a pause. */
  onSpeechStart: () => void;
  /** You paused. The clip holds the whole piece so far; the same id again means it has grown. */
  onPause: (pieceId: number, wav: Blob) => void;
  /** Listening stopped while you were talking (muted). */
  onCutOff: () => void;
  /** While this returns true, nothing is captured. */
  isBlocked: () => boolean;
  /** Whether sound is coming out of the interviewer right now; the mic may pick some of it up. */
  isInterviewerSpeaking?: () => boolean;
};

const WINDOW_MS = 30;
const START_MS = 120; // speech this long counts as talking
const START_OVER_VOICE_MS = 180; // the same while the interviewer talks
const PREROLL_MS = 400; // audio kept from just before speech started
/** Quiet this long is a pause: short enough to get a head start, long enough to sit between words. */
export const PAUSE_MS = 400;
const LONG_PIECE_MS = 12_000; // a piece this long ends at the next pause, so transcribing stays quick
const MAX_PIECE_MS = 60_000;
const MAX_QUIET_TAIL_MS = 10_000;

export class ConversationListener {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private sampleRate = 16000;
  private windowSamples = 480;
  private windowBuf: number[] = [];
  private preroll: Float32Array[] = [];
  private prerollSamples = 0;
  private piece: Float32Array[] | null = null;
  private pieceSamples = 0;
  private pieceId = 0;
  private talking = false;
  private speechRunMs = 0;
  private quietRunMs = 0;
  private noiseFloor = 0.005;
  private echoFloor = 0; // how loud the interviewer is in the mic
  private strictness = 1; // goes up when the interviewer was stopped by something that wasn't you
  private stopped = true;
  /** Current input level, 0..1, for a level meter. */
  level = 0;

  private options: ConversationListenerOptions;

  constructor(options: ConversationListenerOptions) {
    this.options = options;
  }

  get hearingSpeech(): boolean {
    return this.talking;
  }

  async start(): Promise<void> {
    const ctx = await ensureSharedCtx();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    // Only now: without a click, Safari starts audio only on a page that's using the microphone.
    if (ctx.state === "suspended") await ctx.resume();
    this.source = ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(ctx, "pcm-processor");
    this.node.port.onmessage = (event) => this.onFrame(event.data.audio as Float32Array);
    this.source.connect(this.node);
    this.open(ctx.sampleRate);
  }

  /** Start listening to frames at this sample rate. */
  open(sampleRate: number): void {
    this.sampleRate = sampleRate;
    this.windowSamples = Math.round((sampleRate * WINDOW_MS) / 1000);
    this.stopped = false;
  }

  stop(): void {
    this.stopped = true;
    this.node?.disconnect();
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.node = null;
    this.source = null;
    this.stream = null;
    this.endPiece();
    this.level = 0;
  }

  /** What was handed over so far is settled; the next words start a new piece. */
  endPiece(): void {
    this.piece = null;
    this.pieceSamples = 0;
    this.talking = false;
    this.speechRunMs = 0;
    this.quietRunMs = 0;
  }

  /** The interviewer was stopped by a noise or his own echo: listen for something louder next time. */
  falseAlarm(): void {
    this.strictness = Math.min(4, this.strictness * 1.6);
  }

  /** A new reply starts: back to normal. */
  resetStrictness(): void {
    this.strictness = 1;
  }

  onFrame(frame: Float32Array): void {
    if (this.stopped) return;
    for (let i = 0; i < frame.length; i++) this.windowBuf.push(frame[i]);
    while (this.windowBuf.length >= this.windowSamples) {
      this.onWindow(Float32Array.from(this.windowBuf.splice(0, this.windowSamples)));
    }
  }

  private threshold(rms: number, overVoice: boolean): number {
    const quiet = Math.min(0.08, Math.max(0.012, this.noiseFloor * 3));
    if (!overVoice) {
      if (rms <= quiet && !this.talking) this.noiseFloor = this.noiseFloor * 0.97 + rms * 0.03;
      return quiet;
    }
    // His own voice can leak into the mic, so you have to be clearly louder than that leak.
    const needed = Math.min(0.2, Math.max(quiet, 0.02, this.echoFloor * 3) * this.strictness);
    if (rms <= needed && !this.talking) this.echoFloor = this.echoFloor * 0.95 + rms * 0.05;
    return needed;
  }

  private onWindow(win: Float32Array): void {
    let sum = 0;
    for (let i = 0; i < win.length; i++) sum += win[i] * win[i];
    const rms = Math.sqrt(sum / win.length);
    this.level = this.level * 0.6 + Math.min(1, rms / 0.12) * 0.4;

    const overVoice = Boolean(this.options.isInterviewerSpeaking?.());
    const loud = rms > this.threshold(rms, overVoice);

    // Keep a short pre-roll so the first syllable isn't cut off.
    this.preroll.push(win);
    this.prerollSamples += win.length;
    const maxPreroll = (this.sampleRate * PREROLL_MS) / 1000;
    while (this.prerollSamples > maxPreroll && this.preroll.length > 1) {
      this.prerollSamples -= this.preroll.shift()!.length;
    }

    if (this.options.isBlocked()) {
      const wasTalking = this.talking;
      this.endPiece();
      if (wasTalking) this.options.onCutOff();
      return;
    }

    if (this.piece) {
      this.piece.push(win);
      this.pieceSamples += win.length;
    }

    if (!this.talking) {
      this.quietRunMs = loud ? 0 : this.quietRunMs + WINDOW_MS;
      this.speechRunMs = loud ? this.speechRunMs + WINDOW_MS : 0;
      if (this.speechRunMs >= (overVoice ? START_OVER_VOICE_MS : START_MS)) this.startTalking();
      else if (this.piece && this.quietRunMs >= MAX_QUIET_TAIL_MS) this.endPiece();
      return;
    }

    this.quietRunMs = loud ? 0 : this.quietRunMs + WINDOW_MS;
    const pieceMs = (this.pieceSamples / this.sampleRate) * 1000;
    if (this.quietRunMs >= PAUSE_MS) {
      this.talking = false;
      this.speechRunMs = 0;
      this.report(pieceMs >= LONG_PIECE_MS);
    } else if (pieceMs >= MAX_PIECE_MS) {
      // A minute without a pause: hand it over and keep going.
      this.report(true);
      this.startTalking();
    }
  }

  private startTalking(): void {
    if (!this.piece) {
      this.pieceId++;
      this.piece = [...this.preroll];
      this.pieceSamples = this.prerollSamples;
    }
    this.talking = true;
    this.quietRunMs = 0;
    this.options.onSpeechStart();
  }

  private report(ended: boolean): void {
    const samples = new Float32Array(this.pieceSamples);
    let at = 0;
    for (const c of this.piece ?? []) {
      samples.set(c, at);
      at += c.length;
    }
    if (ended) this.endPiece();
    this.options.onPause(this.pieceId, encodeWav(samples, this.sampleRate));
  }
}
