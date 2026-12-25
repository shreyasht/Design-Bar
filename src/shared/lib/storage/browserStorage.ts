// Browser-side storage for the web build.
//
// The Electron app exposes four APIs on `window` from electron/preload.ts and
// stores everything as files in the app's data folder. When the app runs in a
// plain browser those APIs don't exist, so this module provides the same four
// APIs backed by IndexedDB. Everything stays in the user's own browser.

import { defaultSettings, type Settings, type TargetLevel } from "../../../entities/settings/model/types";
import type { CanvasIndex, CanvasMeta, ExcalidrawFile } from "../../../entities/canvas";
import type { SessionKind } from "../../../entities/coding";
import type { PersonalityPick } from "../../../entities/personality";
import type {
  JudgeReport,
  RecordingSession,
  RecordingSummary,
} from "../../../entities/recording";

import { backupBinary, backupJson, backupPaths, backupTrash } from "./diskBackup";

const DB_NAME = "system-design-ai";
const DB_VERSION = 1;
const STORE = "kv";

const SETTINGS_KEY = "settings";
const INDEX_KEY = "canvas-index";
const canvasKey = (canvasId: string) => `canvas:${canvasId}`;
const recordingPrefix = (canvasId: string) => `recording:${canvasId}:`;
const recordingKey = (canvasId: string, sessionId: string) =>
  `${recordingPrefix(canvasId)}${sessionId}`;
const audioKey = (canvasId: string, sessionId: string) => `audio:${canvasId}:${sessionId}`;
const judgeKey = (canvasId: string, sessionId: string) => `judge:${canvasId}:${sessionId}`;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error("Could not open browser storage."));
    };
  });
  return dbPromise;
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * `done` for work that's a single request: closes it at once instead of when the answer has come. Safari
 * freezes a page you leave, and work it still has open then keeps the storage locked for every page after it.
 */
function single<T>(request: IDBRequest<T>): Promise<T> {
  request.transaction?.commit();
  return done(request);
}

async function get<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return single(db.transaction(STORE, "readonly").objectStore(STORE).get(key)) as Promise<
    T | undefined
  >;
}

async function put(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  await single(db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key));
}

async function remove(key: string): Promise<void> {
  const db = await openDb();
  await single(db.transaction(STORE, "readwrite").objectStore(STORE).delete(key));
}

async function getByPrefix<T>(prefix: string): Promise<T[]> {
  const db = await openDb();
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  return single(db.transaction(STORE, "readonly").objectStore(STORE).getAll(range)) as Promise<T[]>;
}

async function removeByPrefix(prefix: string): Promise<void> {
  const db = await openDb();
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  await single(db.transaction(STORE, "readwrite").objectStore(STORE).delete(range));
}

// Store plain JSON copies, the same shape the desktop app writes to disk.
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const blankExcalidrawFile = (): ExcalidrawFile => ({
  type: "excalidraw",
  version: 2,
  source: "system-design-ai",
  elements: [],
  appState: {
    theme: "dark",
    viewBackgroundColor: "#ffffff",
  },
  files: {},
});

async function readIndex(): Promise<CanvasIndex> {
  const index = await get<CanvasIndex>(INDEX_KEY);
  return {
    canvases: Array.isArray(index?.canvases) ? index.canvases : [],
    lastActiveId: index?.lastActiveId,
  };
}

async function writeIndex(index: CanvasIndex): Promise<void> {
  await put(INDEX_KEY, plain(index));
  backupJson(backupPaths.index(), index);
  for (const canvas of index.canvases) backupJson(backupPaths.meta(canvas.id), canvas);
}

/** Put a canvas (with its original id) back from a backup. */
export async function importCanvas(meta: CanvasMeta, data: ExcalidrawFile | null): Promise<void> {
  await put(canvasKey(meta.id), plain(data ?? blankExcalidrawFile()));
  const index = await readIndex();
  if (!index.canvases.some((c) => c.id === meta.id)) {
    index.canvases.push(meta);
    await writeIndex(index);
  }
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const canvasAPI: Window["canvasAPI"] = {
  list: () => readIndex(),

  async create(name: string, kind?: SessionKind, level?: TargetLevel, personality?: PersonalityPick) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Canvas name is required.");
    const index = await readIndex();
    const now = new Date().toISOString();
    const canvas: CanvasMeta = { id: newId(), name: trimmed, createdAt: now, updatedAt: now, ...(kind && kind !== "system-design" && { kind }), ...(level && { level }), ...(personality && { personality }) };
    await put(canvasKey(canvas.id), blankExcalidrawFile());
    backupJson(backupPaths.canvas(canvas.id), blankExcalidrawFile());
    index.canvases.push(canvas);
    index.lastActiveId = canvas.id;
    await writeIndex(index);
    return canvas;
  },

  async load(canvasId: string) {
    let data = await get<ExcalidrawFile>(canvasKey(canvasId));
    if (!data) {
      data = blankExcalidrawFile();
      await put(canvasKey(canvasId), data);
    }
    const index = await readIndex();
    index.lastActiveId = canvasId;
    await writeIndex(index);
    return data;
  },

  async save(canvasId: string, data: ExcalidrawFile) {
    const now = new Date().toISOString();
    await put(canvasKey(canvasId), plain(data));
    backupJson(backupPaths.canvas(canvasId), data, 2000);
    const index = await readIndex();
    index.canvases = index.canvases.map((canvas) =>
      canvas.id === canvasId ? { ...canvas, updatedAt: now } : canvas,
    );
    index.lastActiveId = canvasId;
    await writeIndex(index);
    return index.canvases.find((canvas) => canvas.id === canvasId);
  },

  async rename(canvasId: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Canvas name is required.");
    const index = await readIndex();
    let updated: CanvasMeta | undefined;
    index.canvases = index.canvases.map((canvas) => {
      if (canvas.id !== canvasId) return canvas;
      updated = { ...canvas, name: trimmed, updatedAt: new Date().toISOString() };
      return updated;
    });
    await writeIndex(index);
    return updated;
  },

  async delete(canvasId: string) {
    const index = await readIndex();
    const nextCanvases = index.canvases.filter((canvas) => canvas.id !== canvasId);
    await remove(canvasKey(canvasId));
    await removeByPrefix(recordingPrefix(canvasId));
    await removeByPrefix(`audio:${canvasId}:`);
    await removeByPrefix(`judge:${canvasId}:`);
    backupTrash(backupPaths.canvasDir(canvasId));
    await writeIndex({
      canvases: nextCanvases,
      lastActiveId: index.lastActiveId === canvasId ? nextCanvases[0]?.id : index.lastActiveId,
    });
    return readIndex();
  },
};

async function listRecordings(canvasId: string): Promise<RecordingSummary[]> {
  const sessions = await getByPrefix<RecordingSession>(recordingPrefix(canvasId));
  return sessions
    .map((session) => ({
      sessionId: session.sessionId,
      canvasId,
      canvasName: session.canvasName,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      durationMs: session.durationMs,
      eventCount: session.eventCount,
      hasAudio: session.hasAudio,
      hasTranscription: Boolean(session.transcription && session.transcription.length > 0),
    }))
    .sort((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime());
}

const recordingAPI: Window["recordingAPI"] = {
  list: listRecordings,

  async load(canvasId: string, sessionId: string) {
    const session = await get<RecordingSession>(recordingKey(canvasId, sessionId));
    if (!session) throw new Error("Recording not found.");
    return session;
  },

  async save(canvasId: string, session: RecordingSession) {
    await put(recordingKey(canvasId, session.sessionId), plain(session));
    backupJson(backupPaths.recording(canvasId, session.sessionId), session, 0);
    return listRecordings(canvasId);
  },

  async delete(canvasId: string, sessionId: string) {
    await remove(recordingKey(canvasId, sessionId));
    await remove(audioKey(canvasId, sessionId));
    await remove(judgeKey(canvasId, sessionId));
    backupTrash(backupPaths.recording(canvasId, sessionId));
    backupTrash(backupPaths.audio(canvasId, sessionId));
    backupTrash(backupPaths.judge(canvasId, sessionId));
    return listRecordings(canvasId);
  },

  async saveAudio(canvasId: string, sessionId: string, buffer: ArrayBuffer) {
    await put(audioKey(canvasId, sessionId), buffer);
    backupBinary(backupPaths.audio(canvasId, sessionId), buffer);
  },

  async loadAudio(canvasId: string, sessionId: string) {
    return (await get<ArrayBuffer>(audioKey(canvasId, sessionId))) ?? null;
  },

  async saveJudge(canvasId: string, sessionId: string, report: JudgeReport) {
    await put(judgeKey(canvasId, sessionId), plain(report));
    backupJson(backupPaths.judge(canvasId, sessionId), report, 0);
  },

  async loadJudge(canvasId: string, sessionId: string) {
    return (await get<JudgeReport>(judgeKey(canvasId, sessionId))) ?? null;
  },
};

const settingsAPI: Window["settingsAPI"] = {
  async load(): Promise<Settings> {
    const saved = await get<Partial<Settings>>(SETTINGS_KEY);
    return { ...defaultSettings, ...(saved ?? {}) };
  },
  async save(settings: Settings) {
    await put(SETTINGS_KEY, plain(settings));
  },
};

const recorderAPI: Window["recorderAPI"] = {
  async export(defaultPath: string, json: string) {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = defaultPath;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { canceled: false, filePath: defaultPath };
  },
};

/**
 * Fill in any storage API that the Electron preload script didn't provide.
 * In the desktop app all four already exist, so this does nothing there.
 */
export function installBrowserStorage(): void {
  if (!window.canvasAPI) window.canvasAPI = canvasAPI;
  if (!window.recordingAPI) window.recordingAPI = recordingAPI;
  if (!window.settingsAPI) window.settingsAPI = settingsAPI;
  if (!window.recorderAPI) window.recorderAPI = recorderAPI;
  if (navigator.storage?.persist) {
    // Ask the browser not to clear this site's data under storage pressure.
    void navigator.storage.persist().catch(() => undefined);
  }
}
