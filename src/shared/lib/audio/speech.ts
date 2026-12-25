// Spoken replies. In local mode the natural Kokoro voice runs on this computer
// (served by server/local-ai-server.mjs at /api/tts); otherwise, or if Kokoro
// isn't available, the browser's built-in text-to-speech (Web Speech API) is used.

import { useEffect, useState } from "react";
import { LOCAL_AI } from "../ai/localMode";

type SpeechConfig = { engine: "kokoro" | "browser"; kokoroVoice: string; speed: number };
const config: SpeechConfig = { engine: "kokoro", kokoroVoice: "bm_george", speed: 1 };

/** Called from settings so every reply uses the chosen engine and voice. */
export function configureSpeech(next: Partial<SpeechConfig>): void {
  Object.assign(config, next);
}

export function kokoroAvailable(): boolean {
  return LOCAL_AI && config.engine === "kokoro" && Date.now() > kokoroDownUntil;
}

let kokoroDownUntil = 0;

function browserSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function isSpeechSupported(): boolean {
  return LOCAL_AI || browserSpeechSupported();
}

/** Turn markdown into plain sentences so the voice doesn't read symbols aloud. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " (code omitted) ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, "")
    .replace(/\|/g, ", ")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(\*|_)(.+?)\1/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/https?:\/\/\S+/g, "link")
    .replace(/\n{2,}/g, ". ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/([.!?])\s*\./g, "$1")
    .trim();
}

// Some browsers stop long utterances after ~15 seconds, so speak in sentence-sized pieces.
function splitIntoChunks(text: string, maxLength = 220): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if ((current + " " + sentence).trim().length > maxLength && current) {
      chunks.push(current);
      current = sentence;
    } else {
      current = `${current} ${sentence}`.trim();
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// ---- What's being said right now, and how much of it was heard ----
let playToken = 0;
let paused = false;
let onHold = false;
let whenResumed: Promise<void> = Promise.resolve();
let markResumed: () => void = () => undefined;
/** Pieces said out loud from start to end in the current reply. */
let saidPieces: string[] = [];
/** The piece being said now. `done` is how much of it has been said, 0..1. */
let current: { text: string; done: () => number; leftMs: () => number; last: () => boolean } | null = null;

function startedSaying(piece: NonNullable<typeof current>): void {
  current = piece;
}

function finishedSaying(): void {
  if (current) saidPieces.push(current.text);
  current = null;
}

/** The part of the current reply that has been said out loud, up to the last whole word. */
export function heardText(): string {
  const words = current ? current.text.split(/\s+/) : [];
  const partial = current ? words.slice(0, Math.floor(words.length * Math.min(1, current.done()))).join(" ") : "";
  return [...saidPieces, partial].filter(Boolean).join(" ");
}

/** Everything the microphone could have picked up from the current reply so far. */
export function saidSoFar(): string {
  return [...saidPieces, current?.text ?? ""].filter(Boolean).join(" ");
}

/** True in the last moments of a reply, when talking is answering rather than cutting in. */
export function isNearlyDone(): boolean {
  return Boolean(current && current.last() && current.leftMs() < 1500);
}

/** Freeze the voice mid-word, so it can go on from there if it was only a cough. */
export function pauseSpeaking(): void {
  if (paused) return;
  paused = true;
  whenResumed = new Promise((resolve) => (markResumed = resolve));
  void audioCtx?.suspend().catch(() => undefined);
  if (browserSpeechSupported()) window.speechSynthesis.pause();
}

export function resumeSpeaking(): void {
  if (!paused || onHold) return;
  paused = false;
  markResumed();
  void audioCtx?.resume().catch(() => undefined);
  if (browserSpeechSupported()) window.speechSynthesis.resume();
}

/** While the interview is paused nothing is heard. What he was saying, or says meanwhile, comes when it goes on. */
export function holdSpeech(on: boolean): void {
  onHold = on;
  if (on) pauseSpeaking();
  else resumeSpeaking();
}

/** Browsers only allow sound after a click, and he starts talking a moment later. So call this in the click. */
export function unlockSpeech(): void {
  if (!kokoroAvailable()) return;
  audioCtx = audioCtx ?? new AudioContext();
  void audioCtx.resume().catch(() => undefined);
}

type SpeechHooks = {
  /** Prepare the voice but stay silent until release() is called. */
  held?: boolean;
  /** Called once, when the first sound comes out. */
  onFirstSound?: () => void;
  /** Called when everything has been said (not when it's stopped early). */
  onFinished?: () => void;
};

// ---- Kokoro playback: fetch sentence-sized clips and play them in order ----
let kokoroActive = false;
let kokoroHeld = false;
let audioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let abortController: AbortController | null = null;

async function fetchClip(text: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice: config.kokoroVoice, speed: config.speed }),
    signal,
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Kokoro error ${response.status}`), { status: response.status });
  }
  return response.arrayBuffer();
}

function playBuffer(ctx: AudioContext, buffer: AudioBuffer, token: number, text: string, last: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    if (token !== playToken) return resolve();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    // The context's clock stands still while the voice is paused.
    const startedAt = ctx.currentTime;
    const played = () => ctx.currentTime - startedAt;
    source.onended = () => {
      if (currentSource === source) {
        currentSource = null;
        finishedSaying();
      }
      resolve();
    };
    currentSource = source;
    startedSaying({
      text,
      done: () => played() / buffer.duration,
      leftMs: () => (buffer.duration - played()) * 1000,
      last,
    });
    source.start();
  });
}

type ClipQueue = { add: (text: string) => void; close: () => void; release: () => void };

/**
 * Plays text clips with Kokoro in order as they're added. Clips are requested as
 * soon as they're added, so the next one is usually ready when the current one ends.
 * If Kokoro fails, the rest is read by the browser's voice.
 */
function startKokoroQueue(voiceName?: string, hooks: SpeechHooks = {}): ClipQueue {
  const token = ++playToken;
  kokoroActive = true;
  kokoroHeld = Boolean(hooks.held);
  const controller = new AbortController();
  abortController = controller;
  const texts: string[] = [];
  const clips: Promise<ArrayBuffer>[] = [];
  let closed = false;
  let failedAt = -1;
  let sounded = false;
  let wake: (() => void) | null = null;
  let release: () => void = () => undefined;
  const released = hooks.held ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve();
  const firstSound = () => {
    if (!sounded) hooks.onFirstSound?.();
    sounded = true;
  };
  const readRest = (text: string) =>
    speakWithBrowser(text, voiceName, false, { onFirstSound: firstSound, onFinished: () => closed && hooks.onFinished?.() });

  const add = (text: string) => {
    if (token !== playToken || !text.trim()) return;
    if (failedAt >= 0) {
      readRest(text);
      return;
    }
    texts.push(text);
    const clip = fetchClip(text, controller.signal);
    clip.catch(() => undefined);
    clips.push(clip);
    wake?.();
  };
  const close = () => {
    closed = true;
    wake?.();
  };

  void (async () => {
    audioCtx = audioCtx ?? new AudioContext();
    if (audioCtx.state === "suspended" && !paused) await audioCtx.resume().catch(() => undefined);
    const ctx = audioCtx;
    let i = 0;
    try {
      await released;
      for (;;) {
        if (token !== playToken) return;
        if (i < clips.length) {
          const data = await clips[i];
          if (token !== playToken) return;
          const buffer = await ctx.decodeAudioData(data);
          while (paused) await whenResumed;
          if (token !== playToken) return;
          const index = i;
          const playing = playBuffer(ctx, buffer, token, texts[i], () => closed && index === clips.length - 1);
          firstSound();
          await playing;
          i++;
          continue;
        }
        if (closed) break;
        await new Promise<void>((resolve) => (wake = resolve));
        wake = null;
      }
      kokoroActive = false;
      hooks.onFinished?.();
    } catch (err) {
      if (token !== playToken || (err instanceof DOMException && err.name === "AbortError")) return;
      console.warn("Kokoro voice unavailable, using the browser's voice:", err);
      kokoroDownUntil = Date.now() + 60_000;
      failedAt = i;
      kokoroActive = false;
      readRest(texts.slice(i).join(" "));
    }
  })();

  return {
    add,
    close,
    release: () => {
      if (token === playToken) kokoroHeld = false;
      release();
    },
  };
}

/** True only while sound is actually coming out (not while the first clip is still being made). */
export function isAudiblySpeaking(): boolean {
  if (paused) return false;
  if (currentSource) return true;
  return browserSpeechSupported() && window.speechSynthesis.speaking;
}

/** True while a reply is being read aloud (or its audio is on the way). A reply that's held back doesn't count. */
export function isSpeaking(): boolean {
  if (kokoroActive) return !kokoroHeld;
  return browserSpeechSupported() && (window.speechSynthesis.speaking || window.speechSynthesis.pending);
}

export function stopSpeaking(): void {
  playToken++;
  kokoroActive = false;
  kokoroHeld = false;
  abortController?.abort();
  abortController = null;
  try {
    currentSource?.stop();
    currentSource?.disconnect();
  } catch {
    // already stopped
  }
  currentSource = null;
  current = null;
  saidPieces = [];
  if (browserSpeechSupported()) window.speechSynthesis.cancel();
  resumeSpeaking();
}

export function speakText(text: string, voiceName?: string): void {
  const plain = stripMarkdown(text);
  if (!plain) return;
  stopSpeaking();
  if (kokoroAvailable()) {
    const queue = startKokoroQueue(voiceName);
    for (const chunk of splitIntoChunks(plain, 300)) queue.add(chunk);
    queue.close();
    return;
  }
  speakWithBrowser(plain, voiceName);
}

export type SpeechStream = {
  /** Add the next piece of a reply as it streams in. */
  push: (delta: string) => void;
  /** The reply is complete; speak whatever is left. */
  end: (fullText?: string) => void;
  /** Let a held reply be heard. */
  release: () => void;
  /** Stop this reply, unless another one has already taken over. */
  stop: () => void;
};

/** A first sentence longer than this is started at a comma, so its first words are ready sooner. */
const FIRST_CLAUSE_CHARS = 60;

/** Where the reply's first clip can end: after a full sentence, or at a comma in a long first one. 0 = not yet. */
export function firstCut(buffer: string): number {
  // A sentence ends at . ! or ? followed by a space (so "3.5" or "e.g." mid-word don't split).
  const sentence = /[.!?]["')\]]*\s/.exec(buffer);
  const end = sentence ? sentence.index + sentence[0].length : 0;
  if ((end || buffer.length) <= FIRST_CLAUSE_CHARS) return end;
  const clause = /[,;:]\s/g;
  clause.lastIndex = 25;
  const at = clause.exec(buffer);
  return at && (!end || at.index < end - 20) ? at.index + at[0].length : end;
}

/**
 * Speak a reply while it's still arriving: each sentence is spoken as soon as
 * it's complete, so Hobbs starts talking after the first sentence. With `held`,
 * the voice is made ready but nothing is heard until release().
 */
export function startSpeechStream(voiceName?: string, hooks: SpeechHooks = {}): SpeechStream {
  stopSpeaking();
  let buffer = "";
  let spokenAny = false;
  let received = "";
  if (!kokoroAvailable()) {
    // The browser voice can't start mid-reply cleanly; speak it all at the end.
    let token = playToken;
    let released = !hooks.held;
    let full: string | undefined;
    const speakIfReady = () => {
      if (token !== playToken || !released || full === undefined) return;
      speakWithBrowser(stripMarkdown(full), voiceName, true, hooks);
      full = undefined;
    };
    return {
      push: (delta) => {
        received += delta;
      },
      end: (fullText) => {
        full = fullText ?? received;
        speakIfReady();
      },
      release: () => {
        released = true;
        speakIfReady();
      },
      stop: () => {
        if (token === playToken) stopSpeaking();
        token = -1;
      },
    };
  }
  const queue = startKokoroQueue(voiceName, hooks);
  const token = playToken;
  const flush = (final: boolean) => {
    for (;;) {
      if (!spokenAny) {
        const first = firstCut(buffer);
        if (!first) break;
        queue.add(stripMarkdown(buffer.slice(0, first)));
        buffer = buffer.slice(first);
        spokenAny = true;
        continue;
      }
      const match = /[.!?]["')\]]*\s/.exec(buffer);
      if (!match) break;
      const cut = match.index + match[0].length;
      const sentence = buffer.slice(0, cut);
      // The first piece went out right away; batch later short ones a little.
      if (sentence.trim().length < 40 && !final) {
        const next = /[.!?]["')\]]*\s/.exec(buffer.slice(cut));
        if (!next) break;
        const both = cut + next.index + next[0].length;
        queue.add(stripMarkdown(buffer.slice(0, both)));
        buffer = buffer.slice(both);
      } else {
        queue.add(stripMarkdown(sentence));
        buffer = buffer.slice(cut);
      }
    }
    if (final && buffer.trim()) {
      queue.add(stripMarkdown(buffer));
      buffer = "";
    }
  };
  return {
    push: (delta) => {
      if (token !== playToken) return;
      received += delta;
      buffer += delta;
      flush(false);
    },
    end: (fullText) => {
      if (token !== playToken) return;
      // If nothing streamed (e.g. an error path), speak the full text instead.
      if (!received && fullText) buffer = fullText;
      flush(true);
      queue.close();
    },
    release: queue.release,
    stop: () => {
      if (token === playToken) stopSpeaking();
    },
  };
}

function speakWithBrowser(plain: string, voiceName?: string, cancelFirst = true, hooks: SpeechHooks = {}): void {
  if (!browserSpeechSupported() || !plain) {
    hooks.onFinished?.();
    return;
  }
  const synth = window.speechSynthesis;
  if (cancelFirst) synth.cancel();
  const token = playToken;
  const voice = voiceName ? synth.getVoices().find((v) => v.name === voiceName) : undefined;
  const chunks = splitIntoChunks(plain);
  chunks.forEach((chunk, i) => {
    const utterance = new SpeechSynthesisUtterance(chunk);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    const isLast = i === chunks.length - 1;
    let at = 0;
    utterance.onstart = () => {
      if (token !== playToken) return;
      startedSaying({
        text: chunk,
        done: () => at / chunk.length,
        // About 15 characters a second.
        leftMs: () => ((chunk.length - at) / 15) * 1000,
        last: () => isLast,
      });
      if (i === 0) hooks.onFirstSound?.();
    };
    utterance.onboundary = (e) => (at = e.charIndex);
    utterance.onend = () => {
      if (token !== playToken) return;
      finishedSaying();
      if (isLast) hooks.onFinished?.();
    };
    synth.speak(utterance);
  });
}

/** The voices this browser offers. The list can arrive a moment after page load. */
export function useSpeechVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    browserSpeechSupported() ? window.speechSynthesis.getVoices() : [],
  );
  useEffect(() => {
    if (!browserSpeechSupported()) return;
    const update = () => setVoices(window.speechSynthesis.getVoices());
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);
  return voices;
}

/** Kokoro's voices (local mode only); empty if Kokoro isn't running. */
export function useKokoroVoices(): string[] {
  const [voices, setVoices] = useState<string[]>([]);
  useEffect(() => {
    if (!LOCAL_AI) return;
    let cancelled = false;
    fetch("/api/tts/voices")
      .then((r) => (r.ok ? r.json() : { voices: [] }))
      .then((data: { voices?: string[] }) => {
        if (!cancelled) setVoices(Array.isArray(data.voices) ? data.voices : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return voices;
}
