// A pretend room for testing hands-free mode: a microphone you can speak into,
// speakers that only keep time, and a local server that answers after set delays.
// Everything runs on a simulated clock, so timing is exact and quick to test.
import "./setup";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import type { ChatbotState } from "../../src/entities/chatbot";
import type { Personality } from "../../src/entities/personality";
import { defaultSettings, type Settings } from "../../src/entities/settings/model/types";
import { useChatbotProcess } from "../../src/processes/chatbot/useChatbotProcess";

export const DELAYS = { transcribe: 400, firstSentence: 1800, restOfReply: 400, voice: 600 };
const RATE = 16000;
const STEP_MS = 10;
const realTick = setImmediate;

/** What Hobbs answers to everything. Said at about 15 characters a second. */
export const REPLY = "Okay, that makes sense to me. What happens to the writes when that node goes down for an hour?";

type Clip = { duration: number };

class FakeAudioContext {
  static mic?: (frame: Float32Array) => void;
  sampleRate = RATE;
  destination = {};
  audioWorklet = { addModule: async () => undefined };
  state: "running" | "suspended" = "running";
  private base = 0;
  private since = Date.now();
  private playing = new Set<{ endsAt: number; done: () => void; timer?: ReturnType<typeof setTimeout> }>();
  get currentTime() {
    return this.base + (this.state === "running" ? (Date.now() - this.since) / 1000 : 0);
  }
  async suspend() {
    if (this.state === "suspended") return;
    this.base = this.currentTime;
    this.state = "suspended";
    for (const p of this.playing) clearTimeout(p.timer);
  }
  async resume() {
    if (this.state === "running") return;
    this.state = "running";
    this.since = Date.now();
    for (const p of this.playing) this.arm(p);
  }
  private arm(p: { endsAt: number; done: () => void; timer?: ReturnType<typeof setTimeout> }) {
    if (this.state === "running") p.timer = setTimeout(p.done, Math.max(0, (p.endsAt - this.currentTime) * 1000));
  }
  decodeAudioData = async (data: ArrayBuffer): Promise<Clip> => ({ duration: new TextDecoder().decode(data).length / 15 });
  createMediaStreamSource = () => ({ connect: () => undefined, disconnect: () => undefined });
  createBufferSource() {
    let entry: { endsAt: number; done: () => void; timer?: ReturnType<typeof setTimeout> } | undefined;
    const source = {
      buffer: undefined as Clip | undefined,
      onended: undefined as (() => void) | undefined,
      connect: () => undefined,
      disconnect: () => undefined,
      start: () => {
        entry = {
          endsAt: this.currentTime + source.buffer!.duration,
          done: () => {
            this.playing.delete(entry!);
            source.onended?.();
          },
        };
        this.playing.add(entry);
        this.arm(entry);
      },
      stop: () => {
        if (!entry || !this.playing.has(entry)) return;
        clearTimeout(entry.timer);
        entry.done();
      },
    };
    return source;
  }
  /** Sound is coming out right now. */
  static contexts: FakeAudioContext[] = [];
  constructor() {
    FakeAudioContext.contexts.push(this);
  }
  static get audible() {
    return FakeAudioContext.contexts.some((c) => c.state === "running" && c.playing.size > 0);
  }
}

const later = <T,>(ms: number, value: () => T | Promise<T>, signal?: AbortSignal | null) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => resolve(value()), ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/** With a `welcome`, the interview starts the way the Start button does it; otherwise only the mic opens. */
export async function openRoom(settings: Partial<Settings> = {}, start: { welcome?: string; micBlocked?: boolean; personality?: Personality } = {}) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  const startedAt = Date.now();
  const now = () => Date.now() - startedAt;
  const g = globalThis as unknown as Record<string, unknown>;
  g.AudioContext = FakeAudioContext;
  g.AudioWorkletNode = class {
    port = {
      set onmessage(fn: (e: { data: { audio: Float32Array } }) => void) {
        FakeAudioContext.mic = (audio) => fn({ data: { audio } });
      },
    };
    connect() {}
    disconnect() {
      FakeAudioContext.mic = undefined;
    }
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: "node",
      mediaDevices: {
        getUserMedia: async () => {
          if (start.micBlocked) throw new DOMException("No", "NotAllowedError");
          return { getTracks: () => [] };
        },
      },
    },
  });

  // Each phrase gets its own loudness, so the pretend Whisper can tell which phrases are in a clip.
  const phrases: { from: number; to: number; text: string; level: number }[] = [];
  const say = (text: string, ms: number) => {
    const from = now();
    phrases.push({ from, to: from + ms, text, level: Math.round((0.15 + phrases.length * 0.02) * 1000) / 1000 });
  };
  const hear = async (wav: Blob) => {
    const samples = new Int16Array((await wav.arrayBuffer()).slice(44));
    const levels = new Set<number>();
    for (const s of samples) if (Math.abs(s) > 3000) levels.add(Math.round((Math.abs(s) / 32767) * 1000) / 1000);
    return phrases.filter((p) => [...levels].some((l) => Math.abs(l - p.level) < 0.004)).map((p) => p.text).join(" ");
  };

  const requests = { chat: [] as { at: number; words: string; history: string[]; aborted: boolean }[], transcribe: 0, voice: 0 };
  g.fetch = async (url: string, init?: RequestInit) => {
    const { signal } = init ?? {};
    const ok = (body: BodyInit) => new Response(body, { status: 200 });
    if (url === "/api/transcribe") {
      requests.transcribe++;
      const text = await hear(init!.body as Blob);
      return later(DELAYS.transcribe, () => ok(JSON.stringify({ segments: text ? [{ startMs: 0, endMs: 1, text }] : [] })), signal);
    }
    if (url === "/api/tts") {
      requests.voice++;
      const { text } = JSON.parse(String(init!.body)) as { text: string };
      return later(DELAYS.voice, () => ok(text), signal);
    }
    if (url === "/api/chat") {
      const { messages } = JSON.parse(String(init!.body)) as { messages: { role: string; content: string }[] };
      const request = {
        at: now(),
        // The last message is the clock and the canvas; your words come just before it.
        words: messages[messages.length - 2].content,
        history: messages.slice(1, -2).map((m) => m.content),
        aborted: false,
      };
      requests.chat.push(request);
      signal?.addEventListener("abort", () => (request.aborted = true));
      const cut = REPLY.indexOf(". ") + 2;
      const line = (o: object) => new TextEncoder().encode(`${JSON.stringify(o)}\n`);
      const stream = new ReadableStream({
        async start(c) {
          try {
            await later(DELAYS.firstSentence, () => c.enqueue(line({ delta: REPLY.slice(0, cut) })), signal);
            await later(DELAYS.restOfReply, () => c.enqueue(line({ delta: REPLY.slice(cut) })), signal);
            c.enqueue(line({ done: true, content: REPLY }));
            c.close();
          } catch (err) {
            c.error(err);
          }
        },
      });
      return new Response(stream, { status: 200 });
    }
    return ok("{}");
  };

  const log: { at: number; action: string; text: string }[] = [];
  const stateRef = { current: { messages: [] } as unknown as ChatbotState };
  let chat!: ReturnType<typeof useChatbotProcess>;
  const all: Settings = { ...defaultSettings, openRouterApiKey: "local", geminiApiKey: "local", ...settings };
  const record = (action: string, text: string) => log.push({ at: now(), action, text });
  const App = ({ paused }: { paused?: boolean }) => {
    chat = useChatbotProcess({ settings: all, paused, personality: start.personality, chatbotStateRef: stateRef, onRecordCustomEvent: record as never });
    return null;
  };
  // Just enough of a page for React to run a component that draws nothing.
  const nothing = () => undefined;
  const page: Record<string, unknown> = { nodeType: 9, defaultView: globalThis, addEventListener: nothing, removeEventListener: nothing };
  g.HTMLIFrameElement ??= class {};
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: page, addEventListener: nothing, removeEventListener: nothing };
  g.document ??= page;
  const root = createRoot(box as unknown as Element);
  root.render(createElement(App));

  const sounds: { from: number; to: number }[] = [];
  const pass = async (ms: number) => {
    for (let t = 0; t < ms; t += STEP_MS) {
      await vi.advanceTimersByTimeAsync(STEP_MS);
      await new Promise((resolve) => realTick(resolve));
      const at = now();
      const phrase = phrases.find((p) => at > p.from && at <= p.to);
      const frame = new Float32Array((RATE * STEP_MS) / 1000);
      for (let i = 0; i < frame.length; i++) frame[i] = phrase ? (i % 2 ? phrase.level : -phrase.level) : 0.001;
      FakeAudioContext.mic?.(frame);
      const last = sounds[sounds.length - 1];
      if (FakeAudioContext.audible) {
        if (last && at - last.to <= STEP_MS) last.to = at;
        else sounds.push({ from: at, to: at });
      }
    }
  };
  /** Say something and let it finish. Returns when the last word ended. */
  const speak = async (text: string, ms = 1500) => {
    say(text, ms);
    await pass(ms);
    return now();
  };
  const untilHeard = async (max = 15_000) => {
    const count = sounds.length;
    for (let t = 0; t < max && sounds.length === count; t += STEP_MS) await pass(STEP_MS);
    return sounds.length > count ? sounds[sounds.length - 1].from : undefined;
  };
  await pass(50);
  if (start.welcome) chat.openInterview(start.welcome);
  else chat.toggleConversation();
  await pass(200);
  return {
    pass,
    pause: async (paused: boolean) => {
      root.render(createElement(App, { paused }));
      await pass(STEP_MS);
    },
    speak,
    untilHeard,
    now,
    sounds,
    requests,
    log,
    get audible() {
      return FakeAudioContext.audible;
    },
    get chat() {
      return chat;
    },
    get messages() {
      return stateRef.current.messages.map((m) => `${m.role === "user" ? "you" : "hobbs"}: ${m.text}`);
    },
    close: async () => {
      root.unmount();
      await new Promise((resolve) => realTick(resolve));
      vi.useRealTimers();
    },
  };
}
