// How the code came about, as lines on the interview clock: what was written and
// removed about every half minute, and what each test run gave back.

import { runForJudge } from "../../../entities/coding";
import type { RecordingSession } from "../../../entities/recording";
import { lineDiff } from "../../../shared/utils/lineDiff";
import type { Draft } from "./timeline";

const BUCKET_MS = 30_000;

export function codeLines(session: RecordingSession): Draft[] {
  const { coding, events } = session;
  if (!coding) return [];
  const lines: Draft[] = [];
  let told = coding.startCode;
  let latest: { code: string; atMs: number; bucket: number } | undefined;
  /** Puts what changed since the last telling on the timeline. */
  const tell = () => {
    if (!latest || latest.code === told) return;
    const { added, removed } = lineDiff(told, latest.code);
    const parts = [added.length ? `wrote ${added.join(" | ")}` : "", removed.length ? `took out ${removed.join(" | ")}` : ""];
    const text = parts.filter(Boolean).join("; and ");
    if (text) lines.push({ atMs: latest.atMs, source: "code", who: "Code", text });
    told = latest.code;
  };
  for (const e of events) {
    const atMs = e.elapsedMs ?? 0;
    if (e.action === "code_changed" && e.code !== undefined) {
      const bucket = Math.floor(atMs / BUCKET_MS);
      if (latest && latest.bucket !== bucket) tell();
      latest = { code: e.code, atMs, bucket };
    } else if (e.action === "code_run" && e.run) {
      tell(); // so the run comes after the code it ran
      lines.push({ atMs, source: "tests", who: "Test run", text: runForJudge(e.run) });
    }
  }
  if (latest?.code !== coding.code) latest = { code: coding.code, atMs: session.durationMs, bucket: -1 };
  tell();
  return lines;
}

/** Whether a line of code says anything, as opposed to a bracket on its own. */
export const saysSomething = (line: string) => /[\p{L}\p{N}]/u.test(line);

/** The final code line by line, with when each line first showed up. Lines with only brackets are left out. */
export function finalCodeLines({ coding, events }: RecordingSession): Draft[] {
  if (!coding) return [];
  const kept = events.filter((e) => e.action === "code_changed" && e.code !== undefined);
  return coding.code
    .split("\n")
    .map((l) => l.trim())
    .filter(saysSomething)
    .map((text) => {
      const atMs = coding.startCode.includes(text) ? undefined : kept.find((e) => e.code!.includes(text))?.elapsedMs;
      return { ...(atMs !== undefined && { atMs }), source: "code", who: "Code", text };
    });
}
