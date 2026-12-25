// For the checks that need your signed-in AI tool: the app's own local server, and a fetch that reaches it.

const PORT = 20000 + Math.floor(Math.random() * 5000);
const realFetch = globalThis.fetch;

export type Bridge = {
  stopWorkers(): void;
  server: { close(done: () => void): void };
  BACKEND: { label: string; defaults: { interviewer: string; judge: string; partner: string } };
};

/** `heard` gets every reply as the AI wrote it. */
export async function startRealAi(heard: (reply: string) => void): Promise<{ bridge: Bridge; stop: () => Promise<void> }> {
  process.env.PORT = String(PORT);
  // @ts-expect-error plain JavaScript, no types
  const bridge = (await import("../server/local-ai-server.mjs")) as Bridge & { startServer(o: object): Promise<void> };
  await bridge.startServer({ port: PORT, warm: false });
  // The app calls "/api/..." on its own address; outside a browser that has to be spelled out.
  globalThis.fetch = async (input, init) => {
    const base = `http://127.0.0.1:${PORT}`;
    const response = await realFetch(`${base}${String(input)}`, { ...init, headers: { ...init?.headers, Origin: base } });
    // A streamed reply comes as lines of JSON, with all of it in the last one.
    const last = (await response.clone().text()).trim().split("\n").at(-1) ?? "";
    try {
      const { content } = JSON.parse(last) as { content?: string };
      if (content) heard(content);
    } catch {
      // An error message; the app deals with it.
    }
    return response;
  };
  return {
    bridge,
    stop: async () => {
      globalThis.fetch = realFetch;
      bridge.stopWorkers();
      await new Promise<void>((resolve) => bridge.server.close(resolve));
    },
  };
}
