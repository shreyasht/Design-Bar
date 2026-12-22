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

// ---- Kokoro playback: fetch sentence-sized clips and play them in order ----
let playToken = 0;
let kokoroActive = false;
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

function playBuffer(ctx: AudioContext, buffer: AudioBuffer, token: number): Promise<void> {
  return new Promise((resolve) => {
    if (token !== playToken) return resolve();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      if (currentSource === source) currentSource = null;
      resolve();
    };
    currentSource = source;
    source.start();
  });
}

type ClipQueue = { add: (text: string) => void; close: () => void };

/**
 * Plays text clips with Kokoro in order as they're added. Clips are requested as
 * soon as they're added, so the next one is usually ready when the current one ends.
 * If Kokoro fails, the rest is read by the browser's voice.
 */
function startKokoroQueue(voiceName?: string): ClipQueue {
  const token = ++playToken;
  kokoroActive = true;
  const controller = new AbortController();
  abortController = controller;
  const texts: string[] = [];
  const clips: Promise<ArrayBuffer>[] = [];
  let closed = false;
  let failedAt = -1;
  let wake: (() => void) | null = null;

  const add = (text: string) => {
    if (token !== playToken || !text.trim()) return;
    if (failedAt >= 0) {
      speakWithBrowser(text, voiceName, false);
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
    if (audioCtx.state === "suspended") await audioCtx.resume().catch(() => undefined);
    const ctx = audioCtx;
    let i = 0;
    try {
      for (;;) {
        if (token !== playToken) return;
        if (i < clips.length) {
          const data = await clips[i];
          if (token !== playToken) return;
          const buffer = await ctx.decodeAudioData(data);
          await playBuffer(ctx, buffer, token);
          i++;
          continue;
        }
        if (closed) break;
        await new Promise<void>((resolve) => (wake = resolve));
        wake = null;
      }
    } catch (err) {
      if (token !== playToken || (err instanceof DOMException && err.name === "AbortError")) return;
      console.warn("Kokoro voice unavailable, using the browser's voice:", err);
      kokoroDownUntil = Date.now() + 60_000;
      failedAt = i;
      kokoroActive = false;
      speakWithBrowser(texts.slice(i).join(" "), voiceName, false);
      return;
    } finally {
      if (token === playToken && failedAt < 0) kokoroActive = false;
    }
  })();

  return { add, close };
}

/** True while a reply is being read aloud (or its audio is on the way). */
/** True only while sound is actually coming out (not while the first clip is still being made). */
export function isAudiblySpeaking(): boolean {
  if (currentSource) return true;
  return browserSpeechSupported() && window.speechSynthesis.speaking;
}

export function isSpeaking(): boolean {
  if (kokoroActive) return true;
  return browserSpeechSupported() && (window.speechSynthesis.speaking || window.speechSynthesis.pending);
}

export function stopSpeaking(): void {
  playToken++;
  kokoroActive = false;
  abortController?.abort();
  abortController = null;
  try {
    currentSource?.stop();
  } catch {
    // already stopped
  }
  currentSource = null;
  if (browserSpeechSupported()) window.speechSynthesis.cancel();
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
};

/**
 * Speak a reply while it's still arriving: each sentence is spoken as soon as
 * it's complete, so Jarvis starts talking after the first sentence.
 */
export function startSpeechStream(voiceName?: string): SpeechStream {
  stopSpeaking();
  let buffer = "";
  let spokenAny = false;
  let received = "";
  if (!kokoroAvailable()) {
    // The browser voice can't start mid-reply cleanly; speak it all at the end.
    return {
      push: (delta) => {
        received += delta;
      },
      end: (fullText) => speakText(fullText ?? received, voiceName),
    };
  }
  const queue = startKokoroQueue(voiceName);
  const token = playToken;
  const flush = (final: boolean) => {
    for (;;) {
      // A sentence ends at . ! or ? followed by a space (so "3.5" or "e.g." mid-word don't split).
      const match = /[.!?]["')\]]*\s/.exec(buffer);
      if (!match) break;
      const cut = match.index + match[0].length;
      const sentence = buffer.slice(0, cut);
      // Speak the first sentence right away; batch later short ones a little.
      if (spokenAny && sentence.trim().length < 40 && !final) {
        const next = /[.!?]["')\]]*\s/.exec(buffer.slice(cut));
        if (!next) break;
        const both = cut + next.index + next[0].length;
        queue.add(stripMarkdown(buffer.slice(0, both)));
        buffer = buffer.slice(both);
      } else {
        queue.add(stripMarkdown(sentence));
        buffer = buffer.slice(cut);
      }
      spokenAny = true;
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
  };
}

function speakWithBrowser(plain: string, voiceName?: string, cancelFirst = true): void {
  if (!browserSpeechSupported() || !plain) return;
  const synth = window.speechSynthesis;
  if (cancelFirst) synth.cancel();
  const voice = voiceName ? synth.getVoices().find((v) => v.name === voiceName) : undefined;
  for (const chunk of splitIntoChunks(plain)) {
    const utterance = new SpeechSynthesisUtterance(chunk);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    synth.speak(utterance);
  }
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
