// Replies from a real judge, saved by `npm run judge:check`. When a sample has
// some, the offline tests replay them instead of the hand-written stand-ins.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildJudgePrompt, buildStrongAnswerPrompt } from "../../src/features/judge/api/buildJudgePrompt";
import { readInterview } from "../../src/features/judge/lib/timeline";
import type { Sample } from "./samples";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "recorded");

export type Recording = {
  /** Changes whenever the judge's instructions, rubric or what it sees changes. */
  promptHash: string;
  judge: string;
  /** The strong-answer list first (not for a leadership round), then one reply per judging run. */
  replies: string[];
};

export function promptHash(sample: Sample): string {
  const prompts = [
    ...(sample.session.interview?.leadership ? [] : buildStrongAnswerPrompt(sample.session.question ?? "", sample.level, sample.session.coding)),
    ...buildJudgePrompt(sample.session, readInterview(sample.session), ["(a point)"], sample.level),
  ];
  return createHash("sha256").update(JSON.stringify(prompts)).digest("hex").slice(0, 16);
}

export function loadRecording(id: string): Recording | undefined {
  const file = path.join(DIR, `${id}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Recording) : undefined;
}

export function saveRecording(id: string, recording: Recording): string {
  mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, `${id}.json`);
  writeFileSync(file, `${JSON.stringify(recording, null, 2)}\n`);
  return file;
}
