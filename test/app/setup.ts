// Browser stand-ins for app tests: IndexedDB in memory, `window`, and a fetch
// that records calls to the local server instead of making them.
import "fake-indexeddb/auto";
import { vi } from "vitest";

export const fetchCalls: { url: string; init?: RequestInit }[] = [];

const g = globalThis as unknown as Record<string, unknown>;
g.window = globalThis;
g.fetch = vi.fn(async (url: string, init?: RequestInit) => {
  fetchCalls.push({ url: String(url), init });
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
});
