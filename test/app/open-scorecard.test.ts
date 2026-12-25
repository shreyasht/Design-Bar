// What clicking an interview on the home page opens: the scorecard once it's
// finished and scored, and the interview itself in every other case.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import "./setup";
import type { SessionKind } from "../../src/entities/coding";
import type { JudgeReport, RecordingSession } from "../../src/entities/recording";
import { JudgeReportDialog } from "../../src/features/judge/ui/JudgeReport";
import { loadSessions } from "../../src/pages/HomePage/HomePage";
import { installBrowserStorage } from "../../src/shared/lib/storage/browserStorage";
import { saveRecordingDraft } from "../../src/shared/lib/storage/sessionDrafts";

vi.mock("../../src/shared/components/ui/dialog", () => {
  const box = ({ children }: { children?: unknown }) => createElement("div", null, children as never);
  return { Dialog: box, DialogContent: box, DialogDescription: box, DialogFooter: box, DialogHeader: box, DialogTitle: box };
});

beforeAll(() => installBrowserStorage());

// As the earlier judge saved them: no level, no detailed feedback.
const report = (sessionId: string, overallScore: number) =>
  ({
    sessionId,
    model: "m",
    judgedAt: "2026-12-01T10:00:00.000Z",
    overallScore,
    dimensions: [{ name: "Correctness", score: overallScore, observations: ["All tests passed."] }],
    strengths: ["Clear loop"],
    improvements: ["Say the complexity"],
  }) as JudgeReport;

async function interview(name: string, kind: SessionKind | undefined, recordings: { day: number; score?: number }[]) {
  const canvas = await window.canvasAPI.create(name, kind);
  for (const { day, score } of recordings) {
    const at = `2026-12-0${day}T10:00:00.000Z`;
    const sessionId = `${canvas.id}-${day}`;
    await window.recordingAPI.save(canvas.id, {
      sessionId, canvasId: canvas.id, canvasName: name, startedAt: at, endedAt: at, durationMs: 60_000, eventCount: 0, events: [],
    } as unknown as RecordingSession);
    if (score) await window.recordingAPI.saveJudge(canvas.id, sessionId, report(sessionId, score));
  }
  return canvas.id;
}

const rowOf = async (kind: SessionKind, id: string) => (await loadSessions())[kind].rows.find((r) => r.canvas.id === id)!;

describe("clicking an interview on the home page", () => {
  it.each(["coding", "low-level-design", "system-design"] as const)("opens the latest scorecard of a finished %s interview", async (kind) => {
    const id = await interview("Done twice", kind === "system-design" ? undefined : kind, [{ day: 1, score: 2 }, { day: 2, score: 4 }, { day: 3 }]);
    const row = await rowOf(kind, id);
    expect(row.scorecard).toMatchObject({ sessionId: `${id}-2`, report: { overallScore: 4 } });
  });

  it("opens the interview when there's no score, or nothing recorded", async () => {
    expect((await rowOf("coding", await interview("Not scored", "coding", [{ day: 1 }]))).scorecard).toBeUndefined();
    expect((await rowOf("coding", await interview("Not started", "coding", []))).scorecard).toBeUndefined();
  });

  it("opens the interview when a new attempt is under way, so it can be resumed", async () => {
    const id = await interview("Trying again", "coding", [{ day: 1, score: 3 }]);
    await saveRecordingDraft({ canvasId: id } as never);
    const row = await rowOf("coding", id);
    expect(row).toMatchObject({ status: "in-progress", score: 3 });
    expect(row.scorecard).toBeUndefined();
  });
});

describe("the way on from the scorecard", () => {
  const render = (openInterview?: { label: string; onClick: () => void }) =>
    renderToStaticMarkup(
      createElement(JudgeReportDialog, { report: report("s", 3), canvasName: "Gift Card", durationMs: 60_000, onClose: () => undefined, openInterview }),
    );

  it("offers the interview behind it only where the caller asks for that", () => {
    expect(render({ label: "Open the problem and your code", onClick: () => undefined })).toContain("Open the problem and your code");
    expect(render()).not.toContain("Open the");
  });
});
