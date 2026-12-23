// The report and the dashboard charts as the browser would draw them, from a
// report made by the real pipeline and from one saved by the earlier judge.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import "./setup";
import type { JudgeReport } from "../../src/entities/recording";
import { runJudge } from "../../src/features/judge/lib/runJudge";
import { JudgeReportDialog } from "../../src/features/judge/ui/JudgeReport";
import { SAMPLES } from "../judge/samples";
import { standInReplies } from "../judge/stand-ins";

// Dialogs open in a layer that only exists in a browser; here they're plain boxes.
vi.mock("../../src/shared/components/ui/dialog", () => {
  const box = ({ children }: { children?: unknown }) => createElement("div", null, children as never);
  return { Dialog: box, DialogContent: box, DialogDescription: box, DialogFooter: box, DialogHeader: box, DialogTitle: box };
});

const render = (report: JudgeReport) =>
  renderToStaticMarkup(createElement(JudgeReportDialog, { report, canvasName: "News Feed", durationMs: 1_320_000, onClose: () => undefined }));

describe("the report window", () => {
  it("shows the feedback, the proof and the links", async () => {
    const replies = standInReplies("weak-news-feed");
    let call = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: replies[call++] })));
    const html = render(await runJudge("local", "smart", SAMPLES[2].session, () => undefined, "em"));
    vi.restoreAllMocks();
    for (const text of ["What went well", "Fix these first next time", "Next time:", "You could say:", "Compared with a strong answer (0 of 4 covered)", "Middle of 3 judging runs"]) {
      expect(html).toContain(text);
    }
    expect(html).toMatch(/“I'll just start drawing the main components[^”]*”|“I&#x27;ll just start drawing the main components[^”]*”/);
    expect(html).toMatch(/<a href="https:\/\/[^"]+" target="_blank" rel="noreferrer">/);
    expect(html).not.toContain("penguin");
  });

  it("still opens a report saved by the earlier judge", () => {
    const html = render({
      sessionId: "s",
      model: "m",
      judgedAt: "2026-12-01T10:00:00.000Z",
      overallScore: 3,
      dimensions: [{ name: "Scalability", score: 3, observations: ["Good sharding."] }],
      strengths: ["Clear API"],
      improvements: ["Talk about caching"],
    } as JudgeReport);
    for (const text of ["Good sharding.", "Clear API", "Talk about caching", "Strengths", "Improvements"]) expect(html).toContain(text);
    expect(html).not.toContain("judging run");
  });
});
