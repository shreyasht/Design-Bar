// Rebuild the browser's storage from the disk backup (local mode), e.g. after
// clearing site data or in a fresh browser. Only adds what's missing.

import { importCanvas, rememberAudioOnDisk } from "./browserStorage";
import { backupDir, backupPaths, listBackup, readBackupFile, withoutBackup } from "./diskBackup";
import { saveChatDraft } from "./sessionDrafts";
import type { ExcalidrawFile } from "../../../entities/canvas";
import type { JudgeReport, RecordingSession } from "../../../entities/recording";

async function readJson<T>(relPath: string): Promise<T | null> {
  const data = await readBackupFile(relPath);
  if (!data) return null;
  try {
    return JSON.parse(new TextDecoder().decode(data)) as T;
  } catch {
    return null;
  }
}

export type RestoreResult = { found: number; restored: number; recordings: number };

export function restoredText({ restored, recordings }: RestoreResult): string {
  return `Restored ${restored} interview${restored === 1 ? "" : "s"} and ${recordings} recording${recordings === 1 ? "" : "s"} from your backup folder.`;
}

export async function restoreFromBackup(): Promise<RestoreResult> {
  const dir = backupDir();
  const listing = await listBackup();
  const result: RestoreResult = { found: listing?.canvases.length ?? 0, restored: 0, recordings: 0 };
  if (!listing) return result;
  const existing = new Set((await window.canvasAPI.list()).canvases.map((c) => c.id));
  await withoutBackup(async () => {
    for (const item of listing.canvases) {
      if (!item.meta || existing.has(item.id)) continue;
      const canvas = item.hasCanvas ? await readJson<ExcalidrawFile>(backupPaths.canvas(item.id)) : null;
      await importCanvas({ ...item.meta, id: item.id }, canvas);
      if (item.hasChat) {
        const chat = await readJson<Parameters<typeof saveChatDraft>[0]>(backupPaths.chat(item.id));
        if (chat) await saveChatDraft({ ...chat, canvasId: item.id });
      }
      for (const rec of item.recordings) {
        const session = await readJson<RecordingSession>(backupPaths.recording(item.id, rec.sessionId));
        if (!session) continue;
        await window.recordingAPI.save(item.id, session);
        // Audio stays in the folder and plays from there.
        if (rec.hasAudio) await rememberAudioOnDisk({ canvasId: item.id, sessionId: rec.sessionId, dir });
        if (rec.hasJudge) {
          const report = await readJson<JudgeReport>(backupPaths.judge(item.id, rec.sessionId));
          if (report) await window.recordingAPI.saveJudge(item.id, rec.sessionId, report);
        }
        result.recordings++;
      }
      result.restored++;
    }
  });
  return result;
}
