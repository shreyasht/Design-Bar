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

async function speakWithKokoro(chunks: string[], fallback: (rest: string[]) => void): Promise<void> {
  const token = ++playToken;
  kokoroActive = true;
  abortController = new AbortController();
  const signal = abortController.signal;
  audioCtx = audioCtx ?? new AudioContext();
  if (audioCtx.state === "suspended") await audioCtx.resume().catch(() => undefined);
  const ctx = audioCtx;
  // Fetch the next clip while the current one plays, to keep gaps short.
  let next: Promise<ArrayBuffer> | null = chunks.length ? fetchClip(chunks[0], signal) : null;
  try {
    for (let i = 0; i < chunks.length; i++) {
      const data = await next!;
      next = i + 1 < chunks.length ? fetchClip(chunks[i + 1], signal) : null;
      if (token !== playToken) return;
      const buffer = await ctx.decodeAudioData(data);
      await playBuffer(ctx, buffer, token);
      if (token !== playToken) return;
    }
  } catch (err) {
    if (token !== playToken || (err instanceof DOMException && err.name === "AbortError")) return;
    console.warn("Kokoro voice unavailable, using the browser's voice:", err);
    kokoroDownUntil = Date.now() + 60_000;
    next?.catch(() => undefined);
    kokoroActive = false;
    fallback(chunks);
    return;
  } finally {
    if (token === playToken) kokoroActive = false;
  }
}

/** True while a reply is being read aloud (or its audio is on the way). */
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
    void speakWithKokoro(splitIntoChunks(plain, 300), (rest) => speakWithBrowser(rest.join(" "), voiceName));
    return;
  }
  speakWithBrowser(plain, voiceName);
}

function speakWithBrowser(plain: string, voiceName?: string): void {
  if (!browserSpeechSupported() || !plain) return;
  const synth = window.speechSynthesis;
  synth.cancel();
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
