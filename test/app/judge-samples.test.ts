// The whole judging path on made-up interviews with known scores, offline.
// The replies come from a real judge if some were saved, else from hand-written
// stand-ins. Either way this checks what surrounds the AI: what it gets to see,
// that every quote is real, that a wild run can't swing the score, and that the
// report comes out right. Whether a real judge scores fairly is checked by
// `npm run judge:check`, which needs your AI tool.

import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { runJudge } from "../../src/features/judge/lib/runJudge";
import { AGENT_READING_LIST, CODING_READING_LIST, LEADERSHIP_READING_LIST, LOW_LEVEL_READING_LIST, READING_LIST } from "../../src/features/judge/model/readingList";
import { words } from "../../src/features/judge/lib/textMatch";
import type { JudgeReport } from "../../src/entities/recording";
import { AGENT_SAMPLES, CODING_SAMPLES, LEADERSHIP_SAMPLES, LOW_LEVEL_SAMPLES, SAMPLES, type Sample } from "../judge/samples";
import { standInReplies } from "../judge/stand-ins";
import { loadRecording, promptHash } from "../judge/recorded";

afterEach(() => vi.restoreAllMocks());

async function judge(sample: Sample, replies: string[]): Promise<JudgeReport> {
  let call = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: replies[call++] })));
  return runJudge("local", "smart", sample.session, () => undefined, sample.level);
}

const average = (r: JudgeReport) => r.dimensions.reduce((sum, d) => sum + d.score, 0) / r.dimensions.length;

describe.each([...SAMPLES, ...AGENT_SAMPLES, ...CODING_SAMPLES, ...LOW_LEVEL_SAMPLES, ...LEADERSHIP_SAMPLES].map((s) => [s.id, s] as [string, Sample]))("%s", (_id, sample) => {
  const recording = loadRecording(sample.id);
  const replies = recording?.replies ?? standInReplies(sample.id);

  it("scores inside the fair range", async () => {
    const report = await judge(sample, replies);
    expect(report.overallScore).toBeGreaterThanOrEqual(sample.overall[0]);
    expect(report.overallScore).toBeLessThanOrEqual(sample.overall[1]);
    for (const [area, [low, high]] of Object.entries(sample.areas)) {
      const score = report.dimensions.find((d) => d.name === area)?.score ?? 0;
      expect(score, area).toBeGreaterThanOrEqual(low);
      expect(score, area).toBeLessThanOrEqual(high);
    }
  });

  it("only shows words that are in the recording", async () => {
    const report = await judge(sample, replies);
    const { events, finalScene } = sample.session;
    const code = sample.session.coding?.code ?? "";
    const recorded = ` ${words([...events.map((e) => e.summary), code, ...finalScene.elements.map((e) => e.text ?? "")].join(" ")).join(" ")} `;
    const claims = [...report.dimensions.flatMap((d) => d.observations), ...report.wentWell!, ...report.toImprove!];
    const quotes = claims.flatMap((c) => (typeof c === "string" || !c.quote || c.source === "canvas" ? [] : [c.quote]));
    expect(quotes.length).toBeGreaterThan(5);
    for (const quote of quotes) for (const part of quote.split(" … ")) expect(recorded).toContain(` ${words(part).join(" ")} `);
  });

  it("ends with feedback the candidate can use, linking only to the reading list", async () => {
    const report = await judge(sample, replies);
    expect(report.wentWell!.length).toBeGreaterThan(0);
    expect(report.toImprove!.length).toBeGreaterThanOrEqual(3);
    const list = LEADERSHIP_SAMPLES.includes(sample) ? LEADERSHIP_READING_LIST : LOW_LEVEL_SAMPLES.includes(sample) ? LOW_LEVEL_READING_LIST : sample.session.coding ? CODING_READING_LIST : AGENT_SAMPLES.includes(sample) ? { ...READING_LIST, ...AGENT_READING_LIST } : READING_LIST;
    const known = Object.values(list).flatMap((t) => t.links.map((l) => l.url));
    for (const item of report.toImprove!) {
      expect(item.how).toBeTruthy();
      for (const link of item.read) expect(known).toContain(link.url);
    }
  });

  it.skipIf(!recording)("says so when the judge changed since its replies were saved", () => {
    if (recording!.promptHash !== promptHash(sample)) {
      const message = `The judge's instructions changed since the replies for "${sample.id}" were saved. Run "npm run judge:check" to see if it still scores fairly.`;
      console.log(process.env.GITHUB_ACTIONS ? `::warning::${message}` : message);
    }
  });
});

describe("the samples against each other", () => {
  it("puts the strong interview above the solid one, and the solid one above the weak one", async () => {
    const averages: number[] = [];
    for (const sample of SAMPLES) averages.push(average(await judge(sample, loadRecording(sample.id)?.replies ?? standInReplies(sample.id))));
    expect(averages[0]).toBeGreaterThan(averages[1]);
    expect(averages[1]).toBeGreaterThan(averages[2]);
  });
});

describe("a judge that gets it wrong", () => {
  const strong = SAMPLES[0];

  it("can't swing the score with one wild run, and its made-up quotes are dropped", async () => {
    const report = await judge(strong, standInReplies(strong.id));
    expect(report.runScores).toEqual([4, 5, 1]);
    expect(report.overallScore).toBe(4);
    // The wild run's 1s came with invented quotes, so only two runs count for each area.
    expect(report.dimensions.every((d) => d.runScores!.length === 2 && d.score === 4)).toBe(true);
    expect(report.removedClaims).toBe(strong.session.interview?.curveball ? 14 : 13);
    expect(JSON.stringify(report)).not.toContain("penguin");
  });

  it("still gives a report when a run fails, and fails when they all do", async () => {
    const [points, good] = standInReplies(strong.id);
    const report = await judge(strong, [points, "I can't do that.", good, "{broken"]);
    expect(report.runScores).toEqual([4]);
    await expect(judge(strong, [points, "no", "no", "no"])).rejects.toThrow();
  });

  it("judges without the strong-answer list if that reply is unusable", async () => {
    const [, ...runs] = standInReplies(strong.id);
    const report = await judge(strong, ["sorry", ...runs]);
    expect(report.overallScore).toBe(4);
    expect(report.strongAnswer).toEqual([]);
  });
});
