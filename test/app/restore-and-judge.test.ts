import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "./setup";
import { installBrowserStorage } from "../../src/shared/lib/storage/browserStorage";
import { restoreFromBackup } from "../../src/shared/lib/storage/restoreBackup";
import { loadChatDraft } from "../../src/shared/lib/storage/sessionDrafts";
import { runJudge } from "../../src/features/judge/lib/runJudge";
import type { RecordingSession } from "../../src/entities/recording";

beforeAll(() => installBrowserStorage());
afterEach(() => vi.restoreAllMocks());

const session = {
  schemaVersion: "1",
  app: "system-design-ai",
  sessionId: "rec-1",
  canvasId: "bk-1",
  canvasName: "Ride Hailing",
  startedAt: "2026-02-01T10:00:00.000Z",
  endedAt: "2026-02-01T10:45:00.000Z",
  durationMs: 45 * 60_000,
  eventCount: 0,
  events: [],
  finalScene: { elements: [] },
  interview: { baseMinutes: 45, extensions: 1, nudges: [] },
} as unknown as RecordingSession;

describe("restore from the disk backup", () => {
  it("adds missing canvases, chats, recordings, audio and scores, once", async () => {
    const files: Record<string, unknown> = {
      "sessions/bk-1/canvas.excalidraw": { type: "excalidraw", elements: [], appState: {}, files: {} },
      "sessions/bk-1/chat.json": { canvasId: "bk-1", interviewQuestion: "Ride Hailing", interviewQuestionFull: "Design Uber", messages: [] },
      "sessions/bk-1/recordings/rec-1.session.json": session,
      "sessions/bk-1/recordings/rec-1.judge.json": { overallScore: 4, dimensions: [] },
      "sessions/bk-2/canvas.excalidraw": { type: "excalidraw", elements: [], files: {}, coding: { language: "java", code: "int x;", problemId: "gift-card" } },
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input), "http://x");
      if (url.pathname === "/api/backup/list") {
        return new Response(
          JSON.stringify({
            dir: "/home/me/SolveOutLoud",
            canvases: [
              {
                id: "bk-1",
                meta: { id: "bk-1", name: "Ride Hailing", createdAt: "2026-02-01", updatedAt: "2026-02-01" },
                hasCanvas: true,
                hasChat: true,
                recordings: [{ sessionId: "rec-1", hasAudio: true, hasJudge: true }],
              },
              {
                id: "bk-2",
                meta: { id: "bk-2", name: "Spend the Gift Card", createdAt: "2026-02-02", updatedAt: "2026-02-02", kind: "coding" },
                hasCanvas: true,
                hasChat: false,
                recordings: [],
              },
              { id: "broken", meta: null, hasCanvas: false, hasChat: false, recordings: [] },
            ],
          }),
        );
      }
      const rel = url.searchParams.get("path") ?? "";
      if (rel.endsWith(".audio")) return new Response(new Uint8Array([9, 9]));
      return rel in files ? new Response(JSON.stringify(files[rel])) : new Response("missing", { status: 404 });
    });

    expect(await restoreFromBackup()).toEqual({ found: 3, restored: 2, recordings: 1 });
    expect((await window.canvasAPI.list()).canvases.some((c) => c.id === "bk-1")).toBe(true);
    expect((await loadChatDraft("bk-1"))?.interviewQuestionFull).toBe("Design Uber");
    expect((await window.recordingAPI.loadJudge("bk-1", "rec-1"))?.overallScore).toBe(4);
    expect(new Uint8Array((await window.recordingAPI.loadAudio("bk-1", "rec-1"))!)).toEqual(new Uint8Array([9, 9]));
    // A coding interview comes back as one, with its code.
    expect((await window.canvasAPI.list()).canvases.find((c) => c.id === "bk-2")?.kind).toBe("coding");
    expect(await window.canvasAPI.load("bk-2")).toMatchObject({ coding: { code: "int x;" } });
    // A second restore skips what's already there.
    expect((await restoreFromBackup()).restored).toBe(0);
  });
});

describe("judge", () => {
  it("parses a fenced JSON reply and adds the level and clock details", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            content: '```json\n{"overallScore": 3, "dimensions": [{"name": "Scalability", "score": 3}], "levelVerdict": "Lean hire"}\n```',
          }),
        ),
    );
    const statuses: string[] = [];
    const report = await runJudge("local", "smart", session, (s) => statuses.push(s.state === "running" ? s.step ?? "" : s.state), "staff");
    expect(report).toMatchObject({ overallScore: 3, targetLevel: "Lead / Staff Engineer", levelVerdict: "Lean hire", timeExtensions: 1, plannedMinutes: 45 });
    // No question was recorded, so there's no strong answer to compare with: three judging calls only.
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(statuses[0]).toBe("Judging 3 times");
    expect(statuses[statuses.length - 1]).toBe("done");
  });

  it("reports a reply that isn't a valid scorecard", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: '{"summary": "no scores"}' })));
    const statuses: string[] = [];
    await expect(runJudge("local", "smart", session, (s) => statuses.push(s.state))).rejects.toThrow(/missing required fields/);
    expect(statuses[0]).toBe("running");
    expect(statuses[statuses.length - 1]).toBe("error");
  });
});
