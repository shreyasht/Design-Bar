import { beforeAll, describe, expect, it, vi } from "vitest";
import { fetchCalls } from "./setup";
import { installBrowserStorage } from "../../src/shared/lib/storage/browserStorage";
import {
  clearCanvasDrafts,
  clearRecordingDraft,
  loadAudioParts,
  loadChatDraft,
  loadRecordingDraft,
  saveAudioPiece,
  saveChatDraft,
  saveRecordingDraft,
  type RecordingDraft,
} from "../../src/shared/lib/storage/sessionDrafts";
import { backupPaths, configureBackup, withoutBackup } from "../../src/shared/lib/storage/diskBackup";
import { renameOldKeys } from "../../src/shared/lib/storage/renameOldKeys";
import { defaultSettings } from "../../src/entities/settings/model/types";
import { loadSettings, saveSettings } from "../../src/entities/settings/api/SettingsStore";

beforeAll(() => {
  installBrowserStorage();
  configureBackup({ enabled: true, dir: "~/SolveOutLoudTest" });
});

describe("browser storage (canvases, recordings, settings)", () => {
  it("creates, saves, renames and deletes canvases", async () => {
    const canvas = await window.canvasAPI.create("  URL Shortener ");
    expect(canvas.name).toBe("URL Shortener");
    await expect(window.canvasAPI.create(" ")).rejects.toThrow(/required/);

    await window.canvasAPI.save(canvas.id, { type: "excalidraw", version: 2, source: "test", elements: [], appState: {}, files: {} } as never);
    const index = await window.canvasAPI.list();
    expect(index.canvases.map((c) => c.id)).toContain(canvas.id);

    await window.canvasAPI.rename(canvas.id, "Rate Limiter");
    expect((await window.canvasAPI.list()).canvases.find((c) => c.id === canvas.id)?.name).toBe("Rate Limiter");

    await window.canvasAPI.delete(canvas.id);
    expect((await window.canvasAPI.list()).canvases.find((c) => c.id === canvas.id)).toBeUndefined();
  });

  it("keeps a coding interview's code, which kind it is and the level picked for it", async () => {
    const drawing = await window.canvasAPI.create("Chat App");
    const coding = await window.canvasAPI.create("Two Lists", "coding");
    const design = await window.canvasAPI.create("Parking Lot", "low-level-design", "director");
    await window.canvasAPI.save(coding.id, { type: "excalidraw", version: 2, elements: [], files: {}, coding: { language: "java", code: "int x;" } } as never);
    const { canvases } = await window.canvasAPI.list();
    expect(canvases.find((c) => c.id === coding.id)?.kind).toBe("coding");
    expect(canvases.find((c) => c.id === design.id)).toMatchObject({ kind: "low-level-design", level: "director" });
    expect(canvases.find((c) => c.id === drawing.id)).not.toHaveProperty("kind");
    expect(canvases.find((c) => c.id === drawing.id)).not.toHaveProperty("level");
    expect(await window.canvasAPI.load(coding.id)).toMatchObject({ coding: { code: "int x;" } });
  });

  it("saves recordings with audio and a judge report", async () => {
    const session = {
      schemaVersion: "1",
      app: "system-design-ai",
      sessionId: "s1",
      canvasId: "c1",
      canvasName: "Chat App",
      startedAt: "2026-01-01T10:00:00.000Z",
      endedAt: "2026-01-01T10:45:00.000Z",
      durationMs: 45 * 60_000,
      eventCount: 0,
      events: [],
      finalScene: { elements: [] },
    };
    const list = await window.recordingAPI.save("c1", session as never);
    expect(list.map((r) => r.sessionId)).toEqual(["s1"]);
    await window.recordingAPI.saveAudio("c1", "s1", new Uint8Array([1, 2, 3]).buffer);
    expect(new Uint8Array((await window.recordingAPI.loadAudio("c1", "s1"))!)).toEqual(new Uint8Array([1, 2, 3]));
    await window.recordingAPI.saveJudge("c1", "s1", { overallScore: 3 } as never);
    expect((await window.recordingAPI.loadJudge("c1", "s1"))?.overallScore).toBe(3);
    expect(await window.recordingAPI.delete("c1", "s1")).toEqual([]);
  });

  it("migrates old defaults when settings load", async () => {
    await window.settingsAPI.save({ ...defaultSettings, kokoroVoice: "af_heart", conversationSilenceMs: 1200 });
    const loaded = await loadSettings();
    expect(loaded.kokoroVoice).toBe("bm_george");
    expect(loaded.conversationSilenceMs).toBe(2000);
    // Local mode fills key fields in memory but never saves the placeholder.
    expect(loaded.openRouterApiKey).toBe("local");
    await saveSettings(loaded);
    expect((await window.settingsAPI.load()).openRouterApiKey).toBe("");
  });

  it("switches stopping when you talk over him on once, and keeps it off if you turn it off again", async () => {
    // Settings are saved whole, so the old default is on disk.
    const { bargeInOffered: _, ...old } = { ...defaultSettings, conversationBargeIn: false, conversationSilenceMs: 1700 };
    await window.settingsAPI.save(old);
    const loaded = await loadSettings();
    expect(loaded.conversationBargeIn).toBe(true);
    expect(loaded.conversationSilenceMs).toBe(1700);
    await saveSettings({ ...loaded, conversationBargeIn: false });
    expect((await loadSettings()).conversationBargeIn).toBe(false);
  });

  it("moves the interviewer's old name to the new one once, and keeps a name you chose", async () => {
    const nameAfterLoading = async (saved: object) => {
      await window.settingsAPI.save({ ...defaultSettings, ...saved });
      return (await loadSettings()).interviewerName;
    };
    expect(await nameAfterLoading({ interviewerName: "Jarvis" })).toBe("Hobbs");
    expect(await nameAfterLoading({ interviewerName: "Priya" })).toBe("Priya");
    // Typed in again after the move: that's a choice.
    await saveSettings({ ...(await loadSettings()), interviewerName: "Jarvis" });
    expect((await loadSettings()).interviewerName).toBe("Jarvis");
  });
});

describe("coming from Design Bar, the app's old name", () => {
  const load = async (saved: object) => {
    await window.settingsAPI.save({ ...defaultSettings, ...saved });
    const { appName, backupDir } = await loadSettings();
    return { appName, backupDir };
  };

  it("moves the old name and folder to the defaults, so your config file still sets them, and keeps your own", async () => {
    expect(await load({ appName: "Design Bar", backupDir: "~/DesignBar" })).toEqual({ appName: "Solve Out Loud", backupDir: "~/SolveOutLoud" });
    expect(await load({ appName: "My Room", backupDir: "~/MyRoom" })).toEqual({ appName: "My Room", backupDir: "~/MyRoom" });
  });

  it("keeps small choices saved under the old name", () => {
    const store: Record<string, string> = { "design-bar.home.kind": "coding", "design-bar.coding.sidebarOpen": "true", "solve-out-loud.coding.sidebarOpen": "false", other: "x" };
    // Methods that Object.keys leaves out, as in a browser.
    const method = (value: unknown) => ({ value, enumerable: false });
    Object.defineProperties(store, {
      getItem: method((k: string) => store[k] ?? null),
      setItem: method((k: string, v: string) => void (store[k] = v)),
      removeItem: method((k: string) => void delete store[k]),
    });
    vi.stubGlobal("localStorage", store);
    renameOldKeys();
    vi.unstubAllGlobals();
    expect(store).toEqual({ "solve-out-loud.home.kind": "coding", "solve-out-loud.coding.sidebarOpen": "false", other: "x" });
  });
});

describe("crash-safe drafts", () => {
  it("keeps the chat for each canvas", async () => {
    await saveChatDraft({ canvasId: "c2", interviewQuestion: "Q", interviewQuestionFull: "Full Q", messages: [] });
    expect((await loadChatDraft("c2"))?.interviewQuestionFull).toBe("Full Q");
    expect(await loadChatDraft("missing")).toBeUndefined();
  });

  it("keeps a recording in progress with its audio, and clears it", async () => {
    const draft: RecordingDraft = {
      sessionId: "r1",
      canvasId: "c3",
      canvasName: "News Feed",
      startedAt: "2026-01-01T10:00:00.000Z",
      startedAtMs: 0,
      totalPausedMs: 0,
      events: [],
      audioParts: [{ offsetMs: 0, pieces: 0 }],
    } as unknown as RecordingDraft;
    await saveRecordingDraft(draft);
    await saveAudioPiece("r1", 0, 0, new Blob([new Uint8Array([7, 8])]));
    draft.audioParts = [{ offsetMs: 0, pieces: 1 }];
    await saveRecordingDraft(draft);
    const loaded = await loadRecordingDraft("c3");
    expect(loaded?.sessionId).toBe("r1");
    const parts = await loadAudioParts(loaded!);
    expect(parts).toHaveLength(1);
    await clearRecordingDraft("c3", "r1");
    expect(await loadRecordingDraft("c3")).toBeUndefined();
    await saveChatDraft({ canvasId: "c3", interviewQuestion: "", interviewQuestionFull: "", messages: [] });
    await clearCanvasDrafts("c3");
    expect(await loadChatDraft("c3")).toBeUndefined();
  });
});

describe("disk backup", () => {
  it("mirrors saves to the local server under the chosen folder", async () => {
    fetchCalls.length = 0;
    const canvas = await window.canvasAPI.create("Payments");
    // JSON backups are batched for 0.8 s.
    await new Promise((r) => setTimeout(r, 1000));
    const writes = fetchCalls.filter((c) => c.url.startsWith("/api/backup/write"));
    expect(writes.some((c) => c.url.includes(encodeURIComponent(backupPaths.canvas(canvas.id))))).toBe(true);
    expect(writes.every((c) => c.url.includes("dir=%7E%2FSolveOutLoudTest"))).toBe(true);
  });

  it("pauses backups while restoring", async () => {
    let id = "";
    await withoutBackup(async () => {
      id = (await window.canvasAPI.create("Restored")).id;
    });
    await new Promise((r) => setTimeout(r, 900));
    expect(fetchCalls.filter((c) => c.url.includes(id))).toEqual([]);
  });
});
