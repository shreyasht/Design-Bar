// Hands-free listening for conversation mode: the mic stays open, a simple
// energy-based voice activity detector finds where you start and stop talking,
// and each finished utterance is handed over as a small 16 kHz WAV file.
// No extra libraries; echo cancellation and noise suppression come from the browser.

import { ensureSharedCtx } from "./pcmCapture";
import { encodeWav } from "./mergeAudio";

export type ConversationListenerOptions = {
  /** Silence after speech that ends an utterance. */
  silenceMs: number;
  /** Called with each finished utterance. */
  onUtterance: (wav: Blob, durationMs: number) => void;
  /** Called when speech starts (used to show "hearing you"). */
  onSpeechStart?: () => void;
  /** While this returns true, nothing is captured (muted, thinking, interviewer speaking). */
  isBlocked: () => boolean;
  /** Allow interrupting the interviewer by speaking loudly over it. */
  allowBargeIn?: () => boolean;
  /** Whether the interviewer is speaking right now (for barge-in). */
  isInterviewerSpeaking?: () => boolean;
  onBargeIn?: () => void;
};

const WINDOW_MS = 30;
const START_MS = 120; // speech this long starts an utterance
const PREROLL_MS = 400; // audio kept from just before speech started
const MIN_UTTERANCE_MS = 450; // shorter blips are ignored
const MAX_UTTERANCE_MS = 60_000;
const BARGE_IN_MS = 300;

export class ConversationListener {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private sampleRate = 16000;
  private windowSamples = 480;
  private windowBuf: number[] = [];
  private preroll: Float32Array[] = [];
  private prerollSamples = 0;
  private utterance: Float32Array[] = [];
  private utteranceSamples = 0;
  private voicedMs = 0;
  private speechRunMs = 0;
  private silenceRunMs = 0;
  private bargeRunMs = 0;
  private noiseFloor = 0.005;
  private inSpeech = false;
  private stopped = true;
  /** Current input level, 0..1, for a level meter. */
  level = 0;

  constructor(private options: ConversationListenerOptions) {}

  get hearingSpeech(): boolean {
    return this.inSpeech;
  }

  async start(): Promise<void> {
    const ctx = await ensureSharedCtx();
    if (ctx.state === "suspended") await ctx.resume();
    this.sampleRate = ctx.sampleRate;
    this.windowSamples = Math.round((this.sampleRate * WINDOW_MS) / 1000);
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.source = ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(ctx, "pcm-processor");
    this.node.port.onmessage = (event) => this.onFrame(event.data.audio as Float32Array);
    this.source.connect(this.node);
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
    this.reset();
    this.level = 0;
  }

  private reset(): void {
    this.inSpeech = false;
    this.utterance = [];
    this.utteranceSamples = 0;
    this.voicedMs = 0;
    this.speechRunMs = 0;
    this.silenceRunMs = 0;
  }

  private onFrame(frame: Float32Array): void {
    if (this.stopped) return;
    for (let i = 0; i < frame.length; i++) this.windowBuf.push(frame[i]);
    while (this.windowBuf.length >= this.windowSamples) {
      const win = Float32Array.from(this.windowBuf.splice(0, this.windowSamples));
      this.onWindow(win);
    }
  }

  private onWindow(win: Float32Array): void {
    let sum = 0;
    for (let i = 0; i < win.length; i++) sum += win[i] * win[i];
    const rms = Math.sqrt(sum / win.length);
    this.level = this.level * 0.6 + Math.min(1, rms / 0.12) * 0.4;

    const threshold = Math.min(0.08, Math.max(0.012, this.noiseFloor * 3));
    const loud = rms > threshold;
    if (!loud && !this.inSpeech) {
      this.noiseFloor = this.noiseFloor * 0.97 + rms * 0.03;
    }

    // Keep a short pre-roll so the first syllable isn't cut off.
    this.preroll.push(win);
    this.prerollSamples += win.length;
    const maxPreroll = (this.sampleRate * PREROLL_MS) / 1000;
    while (this.prerollSamples > maxPreroll && this.preroll.length > 1) {
      this.prerollSamples -= this.preroll.shift()!.length;
    }

    if (this.options.isBlocked()) {
      const canBargeIn =
        this.options.allowBargeIn?.() && this.options.isInterviewerSpeaking?.() && this.options.onBargeIn;
      if (canBargeIn && rms > Math.max(threshold * 2.5, 0.05)) {
        this.bargeRunMs += WINDOW_MS;
        if (this.bargeRunMs >= BARGE_IN_MS) {
          this.bargeRunMs = 0;
          this.options.onBargeIn!();
        }
      } else {
        this.bargeRunMs = 0;
      }
      if (this.inSpeech) this.reset();
      this.speechRunMs = 0;
      return;
    }
    this.bargeRunMs = 0;

    if (!this.inSpeech) {
      this.speechRunMs = loud ? this.speechRunMs + WINDOW_MS : 0;
      if (this.speechRunMs >= START_MS) {
        this.inSpeech = true;
        this.utterance = [...this.preroll];
        this.utteranceSamples = this.prerollSamples;
        this.voicedMs = this.speechRunMs;
        this.silenceRunMs = 0;
        this.options.onSpeechStart?.();
      }
      return;
    }

    this.utterance.push(win);
    this.utteranceSamples += win.length;
    if (loud) {
      this.voicedMs += WINDOW_MS;
      this.silenceRunMs = 0;
    } else {
      this.silenceRunMs += WINDOW_MS;
    }
    const durationMs = (this.utteranceSamples / this.sampleRate) * 1000;
    if (this.silenceRunMs >= this.options.silenceMs || durationMs >= MAX_UTTERANCE_MS) {
      const voiced = this.voicedMs;
      const chunks = this.utterance;
      const total = this.utteranceSamples;
      this.reset();
      if (voiced < MIN_UTTERANCE_MS) return;
      const samples = new Float32Array(total);
      let at = 0;
      for (const c of chunks) {
        samples.set(c, at);
        at += c.length;
      }
      this.options.onUtterance(encodeWav(samples, this.sampleRate), durationMs);
    }
  }
}
