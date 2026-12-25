// Mirrors everything the web app stores to plain files on disk (default
// ~/SolveOutLoud), through the local server. Local mode only; best effort, so a
// failed backup never gets in the way of the interview. Restore rebuilds the
// browser's storage from that folder, e.g. in a fresh browser.

import { LOCAL_AI } from "../ai/localMode";

/** `settled`: Settings and the config file have been read, so `dir` is the folder that was really chosen. */
type BackupConfig = { enabled: boolean; dir: string; settled: boolean };
const config: BackupConfig = { enabled: true, dir: "", settled: false };
let suspended = 0;

export function configureBackup(next: Partial<BackupConfig>): void {
  Object.assign(config, next);
}

function active(): boolean {
  return LOCAL_AI && config.enabled && suspended === 0;
}

/** The backup folder as chosen in Settings. */
export const backupDir = () => config.dir.trim();

/** The backup folder when old audio may be kept only there; undefined while backup is off or still loading. */
export const audioDir = () => (active() && config.settled ? backupDir() : undefined);

function url(endpoint: string, relPath?: string, dir = backupDir()): string {
  const params = new URLSearchParams();
  if (dir) params.set("dir", dir);
  if (relPath) params.set("path", relPath);
  return `/api/backup/${endpoint}?${params.toString()}`;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

async function put(relPath: string, body: BodyInit, dir?: string): Promise<void> {
  try {
    const response = await fetch(url("write", relPath, dir), { method: "PUT", body });
    if (!response.ok) console.warn(`Backup of ${relPath} failed: ${response.status} ${await response.text()}`);
  } catch (err) {
    console.warn(`Backup of ${relPath} failed:`, err);
  }
}

/** Save JSON to the backup folder; rapid repeats of the same file are batched. */
export function backupJson(relPath: string, value: unknown, delayMs = 800): void {
  if (!active()) return;
  const text = JSON.stringify(value, null, 2);
  clearTimeout(timers.get(relPath));
  timers.set(
    relPath,
    setTimeout(() => {
      timers.delete(relPath);
      void put(relPath, text);
    }, delayMs),
  );
}

export function backupBinary(relPath: string, data: ArrayBuffer | Blob): void {
  if (!active()) return;
  void put(relPath, data);
}

/** Move a file or folder into the backup's _deleted folder (never deleted outright). */
export function backupTrash(relPath: string): void {
  if (!active()) return;
  clearTimeout(timers.get(relPath));
  void fetch(url("trash", relPath), { method: "POST" }).catch(() => undefined);
}

/** The same for a file the browser no longer has: also when backup is off, or it's in a folder used earlier. */
export function trashOnlyCopy(relPath: string, dir: string): void {
  if (active() && dir === backupDir()) return; // backupTrash does it
  void fetch(url("trash", relPath, dir), { method: "POST" }).catch(() => undefined);
}

const sha256 = async (data: ArrayBuffer) => new Uint8Array(await crypto.subtle.digest("SHA-256", data)).join();

/**
 * Whether the folder has exactly this file. If not, it's written there now, but the answer
 * stays no: only a file read back later counts as safely on disk.
 */
export async function isOnDisk(relPath: string, data: ArrayBuffer, dir: string): Promise<boolean> {
  let copy: ArrayBuffer | null;
  try {
    copy = await readBackupFile(relPath, dir);
  } catch {
    return false; // the server isn't answering
  }
  // Compared by hash, because that doesn't hold up the page while it works.
  if (copy && (await sha256(copy)) === (await sha256(data))) return true;
  await put(relPath, data, dir);
  return false;
}

export const backupPaths = {
  index: () => "index.json",
  stories: () => "stories.json",
  canvasDir: (canvasId: string) => `sessions/${canvasId}`,
  meta: (canvasId: string) => `sessions/${canvasId}/meta.json`,
  canvas: (canvasId: string) => `sessions/${canvasId}/canvas.excalidraw`,
  chat: (canvasId: string) => `sessions/${canvasId}/chat.json`,
  inProgress: (canvasId: string) => `sessions/${canvasId}/in-progress.json`,
  recording: (canvasId: string, sessionId: string) => `sessions/${canvasId}/recordings/${sessionId}.session.json`,
  audio: (canvasId: string, sessionId: string) => `sessions/${canvasId}/recordings/${sessionId}.audio`,
  judge: (canvasId: string, sessionId: string) => `sessions/${canvasId}/recordings/${sessionId}.judge.json`,
};

export type BackupListing = {
  dir: string;
  canvases: Array<{
    id: string;
    meta: { id: string; name: string; createdAt: string; updatedAt: string } | null;
    hasCanvas: boolean;
    hasChat: boolean;
    recordings: Array<{ sessionId: string; hasAudio: boolean; hasJudge: boolean }>;
  }>;
};

export async function listBackup(): Promise<BackupListing | null> {
  if (!LOCAL_AI) return null;
  try {
    const response = await fetch(url("list"));
    return response.ok ? ((await response.json()) as BackupListing) : null;
  } catch {
    return null;
  }
}

export async function readBackupFile(relPath: string, dir?: string): Promise<ArrayBuffer | null> {
  const response = await fetch(url("file", relPath, dir));
  return response.ok ? response.arrayBuffer() : null;
}

/** Run `work` without mirroring its writes back to disk (used while restoring). */
export async function withoutBackup<T>(work: () => Promise<T>): Promise<T> {
  suspended++;
  try {
    return await work();
  } finally {
    suspended--;
  }
}
