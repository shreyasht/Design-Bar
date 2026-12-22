// Local mode: the app runs on your own computer and talks to a small server
// (server/local-ai-server.mjs) instead of OpenRouter and Gemini. That server
// passes prompts to your locally installed Claude Code (`claude -p`) and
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

export type LocalChatMessage = { role: "system" | "user" | "assistant"; content: string };

export async function localChat(
  model: string,
  messages: LocalChatMessage[],
  options?: { temperature?: number; maxTokens?: number },
): Promise<string> {
  const data = await postJson<{ content: string }>(
    "/api/chat",
    { model, messages, ...options },
    300_000,
  );
  return data.content;
}

export type LocalSegment = { startMs: number; endMs: number; text: string };

export async function localTranscribe(audioBlob: Blob): Promise<LocalSegment[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 600_000);
  try {
    const response = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": audioBlob.type || "audio/webm" },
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
