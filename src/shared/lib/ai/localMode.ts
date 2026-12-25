// Local mode: the app runs on your own computer and talks to a small server
// (server/local-ai-server.mjs) instead of OpenRouter and Gemini. That server
// passes prompts to your locally installed Claude Code or Codex and
// transcribes audio with Whisper on your machine. No API keys are needed.
//
// Turned on by building with `--mode claude` (see .env.claude and LOCAL_SETUP.md).

export const LOCAL_AI = import.meta.env.VITE_LOCAL_AI === "1";

/** Placeholder stored in the key fields so the app's "is a key set?" checks pass. */
export const LOCAL_KEY_PLACEHOLDER = "local";

async function postJson<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Local AI server error ${response.status}: ${text}`);
    }
    return JSON.parse(text) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("The local AI server took too long to answer.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

/** A picture sent with a prompt, as base64 without the "data:" part. */
export type ChatPicture = { mediaType: "image/png" | "image/jpeg"; data: string };

export type LocalChatMessage = { role: "system" | "user" | "assistant"; content: string };

// Which model answers: the app's "fast" model id is the interviewer role and its
// "smart" id the judge role. An empty model lets the server use the AI tool's
// default for that role (such as Sonnet and Opus for Claude Code).
const models = { fastId: "", smartId: "", interviewer: "", judge: "" };

export function configureLocalModels(next: Partial<typeof models>): void {
  Object.assign(models, next);
}

/** The AI partner's model id. The server always gives it the smallest model there is, whatever is set. */
export const PARTNER_MODEL = "partner";

function routeFor(model: string): { role: "interviewer" | "judge" | "partner"; aiModel: string } {
  if (model === PARTNER_MODEL) return { role: "partner", aiModel: "" };
  const judge = Boolean(model) && model === models.smartId && models.smartId !== models.fastId;
  return judge ? { role: "judge", aiModel: models.judge } : { role: "interviewer", aiModel: models.interviewer };
}

/** The model you set for the job this id stands for, for showing in a report. */
export function localModelName(model: string): string {
  return routeFor(model).aiModel || "default model";
}

export type LocalAiInfo = { backend: string; label: string; models: { interviewer: string; judge: string; partner: string } };

/** Which AI tool the local server uses and its default models. */
export async function fetchLocalAiInfo(): Promise<LocalAiInfo | null> {
  try {
    const response = await fetch("/api/ai");
    return response.ok ? ((await response.json()) as LocalAiInfo) : null;
  } catch {
    return null;
  }
}

export async function localChat(
  model: string,
  messages: LocalChatMessage[],
  options?: { temperature?: number; maxTokens?: number; onDelta?: (text: string) => void; picture?: ChatPicture; signal?: AbortSignal },
): Promise<string> {
  const { onDelta, signal, ...rest } = options ?? {};
  const route = routeFor(model);
  if (!onDelta) {
    const data = await postJson<{ content: string }>(
      "/api/chat",
      { model, ...route, messages, ...rest },
      // A little longer than the server allows itself, so its own message comes through.
      route.role === "judge" ? 620_000 : 300_000,
    );
    return data.content;
  }
  // Streamed: the reply arrives in pieces, so speech can start on the first sentence.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 300_000);
  signal?.addEventListener("abort", () => controller.abort());
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, ...route, messages, ...rest, stream: true }),
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error(`Local AI server error ${response.status}: ${await response.text()}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let streamed = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line) as { delta?: string; done?: boolean; content?: string; error?: string };
        if (msg.error) throw new Error(msg.error);
        if (msg.delta) {
          streamed += msg.delta;
          onDelta(msg.delta);
        }
        if (msg.done) return msg.content ?? streamed;
      }
    }
    return streamed;
  } catch (err) {
    if (!signal?.aborted && err instanceof DOMException && err.name === "AbortError") {
      throw new Error("The local AI server took too long to answer.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export type LocalSegment = { startMs: number; endMs: number; text: string };

export async function localTranscribe(audioBlob: Blob, options?: { quick?: boolean; signal?: AbortSignal }): Promise<LocalSegment[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 600_000);
  options?.signal?.addEventListener("abort", () => controller.abort());
  try {
    const response = await fetch("/api/transcribe", {
      method: "POST",
      // "quick" = a short voice turn: the server uses faster decoding settings.
      headers: { "Content-Type": audioBlob.type || "audio/webm", ...(options?.quick ? { "X-Transcribe-Mode": "turn" } : {}) },
      body: audioBlob,
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Local transcription failed ${response.status}: ${text}`);
    }
    const data = JSON.parse(text) as { segments: LocalSegment[] };
    return Array.isArray(data.segments) ? data.segments : [];
  } finally {
    clearTimeout(timeout);
  }
}
