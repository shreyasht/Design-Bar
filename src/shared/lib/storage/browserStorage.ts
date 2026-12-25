// Browser-side storage for the web build.
//
// The Electron app exposes four APIs on `window` from electron/preload.ts and
// stores everything as files in the app's data folder. When the app runs in a
// plain browser those APIs don't exist, so this module provides the same four
// APIs backed by IndexedDB. Everything stays in the user's own browser, except
// that in local mode the audio of older recordings moves to the backup folder.

import { defaultSettings, type Settings, type TargetLevel } from "../../../entities/settings/model/types";
import type { CanvasIndex, CanvasMeta, ExcalidrawFile } from "../../../entities/canvas";
import type { SessionKind } from "../../../entities/coding";
import type { PersonalityPick } from "../../../entities/personality";
import type {
  JudgeReport,
  RecordingSession,
  RecordingSummary,
} from "../../../entities/recording";

import { LOCAL_AI } from "../ai/localMode";
import {
  audioDir,
  backupBinary,
  backupDir,
  backupJson,
  backupPaths,
  backupTrash,
  isOnDisk,
  readBackupFile,
  trashOnlyCopy,
} from "./diskBackup";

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
const audioOnDiskPrefix = (canvasId: string) => `audio-on-disk:${canvasId}:`;
const audioOnDiskKey = (canvasId: string, sessionId: string) => `${audioOnDiskPrefix(canvasId)}${sessionId}`;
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

async function get<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return done(db.transaction(STORE, "readonly").objectStore(STORE).get(key)) as Promise<
    T | undefined
  >;
}

async function put(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  await done(db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key));
}

async function remove(key: string): Promise<void> {
  const db = await openDb();
  await done(db.transaction(STORE, "readwrite").objectStore(STORE).delete(key));
}

async function getByPrefix<T>(prefix: string): Promise<T[]> {
  const db = await openDb();
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  return done(db.transaction(STORE, "readonly").objectStore(STORE).getAll(range)) as Promise<T[]>;
}

async function keysByPrefix(prefix: string): Promise<string[]> {
  const db = await openDb();
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  return done(db.transaction(STORE, "readonly").objectStore(STORE).getAllKeys(range)) as Promise<string[]>;
}

async function removeByPrefix(prefix: string): Promise<void> {
  const db = await openDb();
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  await done(db.transaction(STORE, "readwrite").objectStore(STORE).delete(range));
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

/** How many recordings, the newest, keep their audio in the browser too. */
const AUDIO_KEPT = 5;

/** Audio that's only in the backup folder now, and which folder that was. */
type AudioOnDisk = { canvasId: string; sessionId: string; dir: string };

export async function rememberAudioOnDisk(audio: AudioOnDisk): Promise<void> {
  await put(audioOnDiskKey(audio.canvasId, audio.sessionId), audio);
}

async function removeAudioFromBrowser(audio: AudioOnDisk): Promise<void> {
  const key = audioKey(audio.canvasId, audio.sessionId);
  // One transaction, so it's never in neither place.
  const store = (await openDb()).transaction(STORE, "readwrite").objectStore(STORE);
  if (!(await done(store.count(key)))) return; // deleted meanwhile
  store.put(audio, audioOnDiskKey(audio.canvasId, audio.sessionId));
  await done(store.delete(key));
}

/**
 * Keep the browser light: audio of all but the newest recordings stays only in the backup folder.
 * It leaves the browser once the file there has been read back and is the same.
 */
export async function keepOldAudioOnDisk(signal?: AbortSignal): Promise<void> {
  const dir = audioDir();
  if (!dir) return;
  // After a change of folder, bring along what's only in the one before.
  for (const audio of await getByPrefix<AudioOnDisk>("audio-on-disk:")) {
    if (signal?.aborted) return;
    if (audio.dir === dir) continue;
    const file = backupPaths.audio(audio.canvasId, audio.sessionId);
    const data = await readBackupFile(file, audio.dir).catch(() => null);
    if (data && (await isOnDisk(file, data, dir))) await rememberAudioOnDisk({ ...audio, dir });
  }
  const inBrowser = new Set(await keysByPrefix("audio:"));
  const recordings = (await getByPrefix<RecordingSession>("recording:"))
    .filter((r) => inBrowser.has(audioKey(r.canvasId, r.sessionId)))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const { canvasId, sessionId } of recordings.slice(AUDIO_KEPT)) {
    if (signal?.aborted) return;
    const data = await get<ArrayBuffer>(audioKey(canvasId, sessionId));
    if (data && (await isOnDisk(backupPaths.audio(canvasId, sessionId), data, dir))) {
      await removeAudioFromBrowser({ canvasId, sessionId, dir });
    }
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
    const onDisk = await getByPrefix<AudioOnDisk>(audioOnDiskPrefix(canvasId));
    await remove(canvasKey(canvasId));
    await removeByPrefix(recordingPrefix(canvasId));
    await removeByPrefix(`audio:${canvasId}:`);
    await removeByPrefix(audioOnDiskPrefix(canvasId));
    await removeByPrefix(`judge:${canvasId}:`);
    backupTrash(backupPaths.canvasDir(canvasId));
    for (const audio of onDisk) trashOnlyCopy(backupPaths.audio(canvasId, audio.sessionId), audio.dir);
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
    const onDisk = await get<AudioOnDisk>(audioOnDiskKey(canvasId, sessionId));
    await remove(recordingKey(canvasId, sessionId));
    await remove(audioKey(canvasId, sessionId));
    await remove(audioOnDiskKey(canvasId, sessionId));
    await remove(judgeKey(canvasId, sessionId));
    backupTrash(backupPaths.recording(canvasId, sessionId));
    backupTrash(backupPaths.audio(canvasId, sessionId));
    if (onDisk) trashOnlyCopy(backupPaths.audio(canvasId, sessionId), onDisk.dir);
    backupTrash(backupPaths.judge(canvasId, sessionId));
    return listRecordings(canvasId);
  },

  async saveAudio(canvasId: string, sessionId: string, buffer: ArrayBuffer) {
    await put(audioKey(canvasId, sessionId), buffer);
    backupBinary(backupPaths.audio(canvasId, sessionId), buffer);
  },

  async loadAudio(canvasId: string, sessionId: string) {
    const inBrowser = await get<ArrayBuffer>(audioKey(canvasId, sessionId));
    if (inBrowser || !LOCAL_AI) return inBrowser ?? null;
    const onDisk = await get<AudioOnDisk>(audioOnDiskKey(canvasId, sessionId));
    // The folder may have been moved since, and the new place set in Settings.
    for (const dir of new Set([onDisk?.dir ?? backupDir(), backupDir()])) {
      const data = await readBackupFile(backupPaths.audio(canvasId, sessionId), dir).catch(() => null);
      if (data) return data;
    }
    return null;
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
