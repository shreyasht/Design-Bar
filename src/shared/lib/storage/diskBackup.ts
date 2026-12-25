// Mirrors everything the web app stores to plain files on disk (default
// ~/SolveOutLoud), through the local server. Local mode only; best effort, so a
// failed backup never gets in the way of the interview. Restore rebuilds the
// browser's storage from that folder, e.g. in a fresh browser.

import { LOCAL_AI } from "../ai/localMode";

type BackupConfig = { enabled: boolean; dir: string };
const config: BackupConfig = { enabled: true, dir: "" };
let suspended = 0;

export function configureBackup(next: Partial<BackupConfig>): void {
  Object.assign(config, next);
}

function active(): boolean {
  return LOCAL_AI && config.enabled && suspended === 0;
}

function url(endpoint: string, relPath?: string): string {
  const params = new URLSearchParams();
  if (config.dir.trim()) params.set("dir", config.dir.trim());
  if (relPath) params.set("path", relPath);
  return `/api/backup/${endpoint}?${params.toString()}`;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

async function put(relPath: string, body: BodyInit): Promise<void> {
  try {
    const response = await fetch(url("write", relPath), { method: "PUT", body });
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

export async function readBackupFile(relPath: string): Promise<ArrayBuffer | null> {
  const response = await fetch(url("file", relPath));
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
