import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
import { defaultSettings, type Settings } from "../../src/entities/settings/model/types";
import { changeSettings, loadSettings, saveSettings } from "../../src/entities/settings/api/SettingsStore";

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
  });

  it("drops the API keys and models an older version kept", async () => {
    await window.settingsAPI.save({ ...defaultSettings, interviewMinutes: 60, openRouterApiKey: "sk-old", geminiApiKey: "old", fastModel: "x" } as never);
    const loaded = await loadSettings();
    expect(loaded.interviewMinutes).toBe(60);
    await saveSettings(loaded);
    expect(JSON.stringify(await window.settingsAPI.load())).not.toMatch(/sk-old|geminiApiKey|fastModel/);
  });

  it("switches stopping when you talk over him on once, and keeps it off if you turn it off again", async () => {
    // Settings used to be saved whole, so the old default is on disk.
    const { bargeInOffered: _, ...old } = { ...defaultSettings, conversationBargeIn: false, conversationSilenceMs: 1700 };
    await window.settingsAPI.save(old);
    const loaded = await loadSettings();
    expect(loaded.conversationBargeIn).toBe(true);
    expect(loaded.conversationSilenceMs).toBe(1700);
    await saveSettings(changeSettings(loaded, { conversationBargeIn: false }));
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
    await saveSettings(changeSettings(await loadSettings(), { interviewerName: "Jarvis" }));
    expect((await loadSettings()).interviewerName).toBe("Jarvis");
  });
});

describe("your choices in Settings and your config file", () => {
  /** What the app shows after a reload, with this in solve-out-loud.config.json. */
  const reload = async (file: object = {}) => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ settings: file })));
    try {
      return await loadSettings();
    } finally {
      vi.unstubAllGlobals();
    }
  };
  const change = async (patch: Partial<Settings>, file: object) => saveSettings(changeSettings(await reload(file), patch));
  const file = { interviewerName: "Priya", targetLevel: "director", enableCurveballs: false };

  beforeEach(() => window.settingsAPI.save({ ...defaultSettings, chosen: [] }));

  it("takes what you never changed from the file, and the rest from the defaults", async () => {
    expect(await reload(file)).toMatchObject({ ...file, interviewMinutes: 45 });
  });

  it("keeps a choice that's the same as the default, whatever the file says", async () => {
    await change({ interviewerName: "Hobbs", enableCurveballs: true }, file);
    expect(await reload(file)).toMatchObject({ interviewerName: "Hobbs", enableCurveballs: true, targetLevel: "director" });
  });

  it("follows the file when you edit it, also after changing something else in the app", async () => {
    await change({ interviewMinutes: 60 }, file);
    expect(await reload({ ...file, interviewerName: "Asha" })).toMatchObject({ interviewerName: "Asha", interviewMinutes: 60 });
    expect(await reload()).toMatchObject({ interviewerName: "Hobbs", targetLevel: "em", interviewMinutes: 60 });
    expect(JSON.stringify(await window.settingsAPI.load())).not.toContain("Priya");
  });

  it("keeps a voice and a pause you pick that used to be defaults", async () => {
    await change({ kokoroVoice: "af_heart", conversationSilenceMs: 800 }, {});
    expect(await reload()).toMatchObject({ kokoroVoice: "af_heart", conversationSilenceMs: 800 });
  });

  describe("in a browser with settings from before choices were kept", () => {
    // Saved whole: what the file said then, one choice, and a default.
    const saved = { ...defaultSettings, ...file, interviewerRenamed: true, bargeInOffered: true, interviewMinutes: 60 };

    it("shows the same as before", async () => {
      await window.settingsAPI.save(saved);
      expect(await reload(file)).toMatchObject({ ...file, interviewMinutes: 60, chosen: ["interviewMinutes"] });
    });

    it("keeps what differs from the file as your choice", async () => {
      await window.settingsAPI.save({ ...saved, interviewerName: "Sam" });
      expect(await reload(file)).toMatchObject({ interviewerName: "Sam", targetLevel: "director" });
    });

    it("keeps everything that isn't a default when there's no file", async () => {
      await window.settingsAPI.save(saved);
      expect(await reload()).toMatchObject({ ...file, interviewMinutes: 60 });
    });

    it("keeps a default you pick from now on", async () => {
      await window.settingsAPI.save(saved);
      await change({ interviewerName: "Hobbs" }, file);
      expect(await reload(file)).toMatchObject({ interviewerName: "Hobbs", targetLevel: "director", interviewMinutes: 60 });
    });
  });

  it("ignores an app name in the file or saved earlier: that's no longer a setting", async () => {
    await window.settingsAPI.save({ ...defaultSettings, appName: "My Room" } as Settings);
    expect(await reload({ appName: "My Room", interviewerName: "Priya" })).not.toHaveProperty("appName");
    await change({ interviewMinutes: 60 }, { appName: "My Room" });
    expect(await window.settingsAPI.load()).not.toHaveProperty("appName");
  });
});

describe("coming from Design Bar, the app's old name", () => {
  const load = async (saved: object) => {
    await window.settingsAPI.save({ ...defaultSettings, ...saved });
    return (await loadSettings()).backupDir;
  };

  it("moves the old backup folder to the default, so your config file still sets it, and keeps your own", async () => {
    expect(await load({ backupDir: "~/DesignBar" })).toBe("~/SolveOutLoud");
    expect(await load({ backupDir: "~/MyRoom" })).toBe("~/MyRoom");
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

describe("leaving the page while something is being saved", () => {
  // Safari freezes the page you leave. Work that waits for that page to answer then locks the storage for the next one.
  it("never leaves work open that only this page can finish", async () => {
    const { transaction } = IDBDatabase.prototype;
    const open: IDBTransaction[] = [];
    let started = 0;
    const waiting: number[] = [];
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      const work = transaction.apply(this, args);
      const commit = work.commit.bind(work);
      started++;
      open.push(work);
      work.commit = () => {
        open.splice(open.indexOf(work), 1);
        commit();
      };
      // As soon as the app's own code has run, before any answer from the storage.
      queueMicrotask(() => waiting.push(open.length));
      return work;
    });
    try {
      const { id } = await window.canvasAPI.create("Chat App");
      await window.canvasAPI.save(id, { type: "excalidraw", version: 2, source: "test", elements: [], appState: {}, files: {} } as never);
      await window.canvasAPI.load(id);
      await window.recordingAPI.saveAudio(id, "s1", new ArrayBuffer(8));
      await window.recordingAPI.list(id);
      await saveAudioPiece("s1", 0, 0, new Blob(["a"]));
      await saveChatDraft({ canvasId: id, interviewQuestion: "Q", interviewQuestionFull: "Q", messages: [] });
      await loadChatDraft(id);
      await clearRecordingDraft(id, "s1");
      await window.canvasAPI.delete(id);
    } finally {
      vi.restoreAllMocks();
    }
    expect(started).toBeGreaterThan(20);
    expect(waiting.filter((n) => n > 0)).toEqual([]);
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
