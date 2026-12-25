// Crash-safe drafts: the interviewer chat for each canvas and any recording in
// progress (events + audio), saved continuously in the browser's IndexedDB so a
// refresh, a closed tab or a crash doesn't lose the interview. Works in the
// web build, local mode and the Electron app (its window has IndexedDB too).

import type { ChatbotMessage } from "../../types";
import type { CodingRecord } from "../../../entities/coding";
import type { InterviewMeta } from "../../../entities/recording/model/types";
import { backupJson, backupPaths, backupTrash } from "./diskBackup";

const DB_NAME = "system-design-ai-drafts";
const DB_VERSION = 1;
const STORE = "drafts";

export type ChatDraft = {
  canvasId: string;
  interviewQuestion: string;
  interviewQuestionFull: string;
  messages: ChatbotMessage[];
  savedAt: string;
};

/** One continuous stretch of audio. A resumed recording has one part per stretch. */
export type AudioPartInfo = {
  /** Recording time (ms since start, pauses included) when this part began. */
  offsetMs: number;
  /** Number of saved pieces for this part. */
  pieces: number;
  mimeType?: string;
};

export type RecordingDraft = {
  sessionId: string;
  canvasId: string;
  canvasName: string;
  question?: string;
  startedAt: string;
  startedAtMs: number;
  totalPausedMs: number;
  pausedAtMs?: number;
  /** Internal recorder events (plain JSON). */
  events: unknown[];
  audioEnabled: boolean;
  audioParts: AudioPartInfo[];
  interview?: InterviewMeta;
  coding?: CodingRecord;
  /** When this draft was last written; a gap after this counts as a pause on resume. */
  savedAtMs: number;
};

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
      reject(request.error ?? new Error("Could not open draft storage."));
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
  return (await single(db.transaction(STORE, "readonly").objectStore(STORE).get(key))) as T | undefined;
}

async function put(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  await single(db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key));
}

async function removeRange(prefix: string): Promise<void> {
  const db = await openDb();
  await single(
    db
      .transaction(STORE, "readwrite")
      .objectStore(STORE)
      .delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`)),
  );
}

async function remove(key: string): Promise<void> {
  const db = await openDb();
  await single(db.transaction(STORE, "readwrite").objectStore(STORE).delete(key));
}

const chatKey = (canvasId: string) => `chat:${canvasId}`;
const recordingKey = (canvasId: string) => `recording:${canvasId}`;
const audioPrefix = (sessionId: string) => `audio:${sessionId}:`;
const audioKey = (sessionId: string, part: number, piece: number) =>
  `${audioPrefix(sessionId)}${String(part).padStart(3, "0")}:${String(piece).padStart(6, "0")}`;

// ---- chat ----

export async function loadChatDraft(canvasId: string): Promise<ChatDraft | undefined> {
  try {
    return await get<ChatDraft>(chatKey(canvasId));
  } catch {
    return undefined;
  }
}

export async function saveChatDraft(draft: Omit<ChatDraft, "savedAt">): Promise<void> {
  try {
    if (!draft.messages.length && !draft.interviewQuestion && !draft.interviewQuestionFull) {
      await remove(chatKey(draft.canvasId));
      return;
    }
    const saved = { ...draft, savedAt: new Date().toISOString() };
    await put(chatKey(draft.canvasId), JSON.parse(JSON.stringify(saved)));
    backupJson(backupPaths.chat(draft.canvasId), saved, 1500);
  } catch (err) {
    console.warn("Could not save chat draft:", err);
  }
}

// ---- recording ----

export async function loadRecordingDraft(canvasId: string): Promise<RecordingDraft | undefined> {
  try {
    return await get<RecordingDraft>(recordingKey(canvasId));
  } catch {
    return undefined;
  }
}

const inProgressBackupAt = new Map<string, number>();

export async function saveRecordingDraft(draft: RecordingDraft): Promise<void> {
  await put(recordingKey(draft.canvasId), JSON.parse(JSON.stringify(draft)));
  // Mirror the recording in progress to disk every 15 seconds or so.
  const last = inProgressBackupAt.get(draft.canvasId) ?? 0;
  if (Date.now() - last > 15_000) {
    inProgressBackupAt.set(draft.canvasId, Date.now());
    backupJson(backupPaths.inProgress(draft.canvasId), draft, 0);
  }
}

export async function saveAudioPiece(
  sessionId: string,
  part: number,
  piece: number,
  blob: Blob,
): Promise<void> {
  await put(audioKey(sessionId, part, piece), blob);
}

/** One Blob per audio part, in order (pieces of a part join into a valid file). */
export async function loadAudioParts(draft: RecordingDraft): Promise<Blob[]> {
  const parts: Blob[] = [];
  for (let part = 0; part < draft.audioParts.length; part++) {
    const info = draft.audioParts[part];
    const pieces: Blob[] = [];
    for (let piece = 0; piece < info.pieces; piece++) {
      const blob = await get<Blob>(audioKey(draft.sessionId, part, piece));
      if (blob) pieces.push(blob);
    }
    parts.push(new Blob(pieces, { type: info.mimeType || pieces[0]?.type || "audio/webm" }));
  }
  return parts;
}

export async function clearRecordingDraft(canvasId: string, sessionId?: string): Promise<void> {
  try {
    const draft = sessionId ? undefined : await get<RecordingDraft>(recordingKey(canvasId));
    const id = sessionId ?? draft?.sessionId;
    await remove(recordingKey(canvasId));
    if (id) await removeRange(audioPrefix(id));
    inProgressBackupAt.delete(canvasId);
    backupTrash(backupPaths.inProgress(canvasId));
  } catch (err) {
    console.warn("Could not clear recording draft:", err);
  }
}

export async function clearCanvasDrafts(canvasId: string): Promise<void> {
  await clearRecordingDraft(canvasId);
  try {
    await remove(chatKey(canvasId));
  } catch {
    // ignore
  }
}
