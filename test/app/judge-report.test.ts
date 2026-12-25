import { describe, expect, it } from "vitest";
import "./setup";
import { combineRuns, middle, readRun, type JudgeRun } from "../../src/features/judge/lib/combineRuns";
import { readInterview } from "../../src/features/judge/lib/timeline";
import { RUBRIC, barFor, rubricFor } from "../../src/features/judge/model/rubric";
import { AGENT_READING_LIST, READING_LIST, linksFor } from "../../src/features/judge/model/readingList";
import { buildScorecard } from "../../src/features/judge/lib/scorecard";
import { areaTrends } from "../../src/pages/ScoresPage/areaTrends";
import { targetLevelLabels, type TargetLevel } from "../../src/entities/settings/model/types";
import type { JudgeReport } from "../../src/entities/recording";
import { SAMPLES } from "../judge/samples";

const LEVELS = Object.keys(targetLevelLabels) as TargetLevel[];
const session = SAMPLES[0].session;

describe("the rubric", () => {
  it("names each area once", () => {
    expect(new Set(RUBRIC.map((a) => a.name)).size).toBe(RUBRIC.length);
  });

  it.each(LEVELS)("says what a 1, 3 and 5 look like for every area at %s level", (level) => {
    const areas = rubricFor(level, session);
    expect(areas.length).toBeGreaterThanOrEqual(12);
    for (const area of areas) {
      expect(area.below, area.name).toMatch(/1: .*2: /);
      expect(barFor(area, level).length, area.name).toBeGreaterThan(20);
      expect(area.above, area.name).toMatch(/4: .*5: /);
    }
  });

  it("only scores the curveball when there was one, and delivery for managers", () => {
    const names = (level: TargetLevel, s = session) => rubricFor(level, s).map((a) => a.name);
    expect(names("em")).toContain("Adapting to the Curveball");
    expect(names("em", { ...session, interview: { baseMinutes: 45, extensions: 0, nudges: [] } })).not.toContain("Adapting to the Curveball");
    for (const level of ["em", "senior-em", "director"] as const) expect(names(level)).toContain("Delivery & Org Judgment");
    expect(names("staff")).not.toContain("Delivery & Org Judgment");
    expect(names("senior-staff")).toContain("Technical Strategy");
    expect(names("staff")).toContain("Technical Strategy");
  });
});

describe("combining runs", () => {
  const run = (score: number, extra: Partial<JudgeRun> = {}): JudgeRun => ({
    dimensions: [{ name: "Scalability", score, observations: [{ note: `gave ${score}`, quote: "q" }] }],
    overallScore: score,
    levelVerdict: `verdict ${score}`,
    wentWell: [],
    toImprove: [],
    strongAnswer: [],
    stories: [],
    removedClaims: 0,
    ...extra,
  });
  const combine = (...runs: JudgeRun[]) => combineRuns(runs, ["Scalability"], ["A point"]);

  it("takes the middle score, and its reasons and verdict", () => {
    const result = combine(run(2), run(5), run(3));
    expect(result).toMatchObject({ overallScore: 3, runScores: [2, 5, 3], levelVerdict: "verdict 3" });
    expect(result.dimensions[0]).toMatchObject({ score: 3, runScores: [2, 5, 3], observations: [{ note: "gave 3" }] });
  });

  it("takes the lower one when only two runs worked", () => {
    expect(middle([4, 3])).toBe(3);
    expect(combine(run(4), run(3)).overallScore).toBe(3);
  });

  it("doesn't count a score with no proof, unless no run has any", () => {
    const bare = (score: number) => run(score, { dimensions: [{ name: "Scalability", score, observations: [] }] });
    expect(combine(bare(5), bare(5), run(3)).dimensions[0]).toMatchObject({ score: 3, runScores: [3] });
    expect(combine(bare(5), bare(4), bare(4)).dimensions[0]).toMatchObject({ score: 4, unproven: true });
  });

  it("compares with the strong answer by the middle vote", () => {
    const vote = (status: "covered" | "partly" | "missed", atMs?: number) => run(3, { strongAnswer: [{ point: "A point", status, atMs }] });
    expect(combine(vote("covered", 5), vote("covered"), vote("missed")).strongAnswer).toEqual([{ point: "A point", status: "covered", atMs: 5 }]);
    expect(combine(vote("covered"), vote("partly", 9), vote("missed")).strongAnswer[0].status).toBe("partly");
  });

  it("turns away replies without usable scores", () => {
    const interview = readInterview(session);
    const read = (raw: Record<string, unknown>) => readRun(raw, interview, ["Scalability"], []);
    expect(() => read({ overallScore: 3, dimensions: [] })).toThrow(/missing required fields/);
    expect(() => read({ overallScore: 9, dimensions: [{ name: "Scalability", score: 3 }] })).toThrow(/missing required fields/);
    expect(read({ overallScore: "3", dimensions: [{ name: "scalability", score: 3.2 }] }).dimensions).toEqual([
      { name: "Scalability", score: 3, observations: [] },
    ]);
  });
});

describe("the reading list", () => {
  const topics = [...Object.entries(READING_LIST), ...Object.entries(AGENT_READING_LIST)];
  const links = topics.flatMap(([, t]) => t.links);

  it("has clean links for every topic", () => {
    expect(new Set(topics.map(([topic]) => topic)).size).toBe(topics.length);
    for (const [topic, { about, links: own }] of topics) {
      expect(topic).toMatch(/^[a-z-]+$/);
      expect(about, topic).toBeTruthy();
      expect(own.length, topic).toBeGreaterThan(0);
    }
    for (const { title, source, url } of links) {
      expect(title && source, url).toBeTruthy();
      const { protocol, search, hash } = new URL(url);
      expect([protocol, search, hash], url).toEqual(["https:", "", ""]);
    }
  });

  it("gives links by topic, once each, and ignores topics the judge made up", () => {
    const [first, second] = topics;
    expect(linksFor([first[0], first[0], "made-up", "constructor", second[0]])).toEqual(
      [...first[1].links, ...second[1].links].filter((l, i, all) => all.findIndex((o) => o.url === l.url) === i),
    );
  });
});

describe("scores by area", () => {
  const judged = (date: string, scores: Record<string, number>, extra: Partial<JudgeReport> = {}) => ({
    date,
    title: `Interview of ${date}`,
    report: { dimensions: Object.entries(scores).map(([name, score]) => ({ name, score, observations: [] })), runScores: [3], ...extra } as unknown as JudgeReport,
  });

  it("follows each area over time, weakest first", () => {
    const trends = areaTrends([
      judged("2026-01-03", { Scalability: 4, Communication: 2 }),
      judged("2026-01-01", { Scalability: 2, Communication: 2 }, { runScores: undefined }),
      judged("2026-01-02", { Scalability: 3 }),
    ]);
    expect(trends.map((t) => t.name)).toEqual(["Communication", "Scalability"]);
    expect(trends[1]).toMatchObject({ latest: 4, previous: 3 });
    expect(trends[1].points.map((p) => p.score)).toEqual([2, 3, 4]);
    expect(trends[1].points.map((p) => p.olderJudge)).toEqual([true, false, false]);
  });

  it("goes by recent interviews, so an old bad score doesn't stick", () => {
    const trends = areaTrends([
      judged("1", { A: 1, B: 3 }),
      ...["2", "3", "4"].map((d) => judged(d, { A: 5, B: 3 })),
    ]);
    expect(trends.map((t) => t.name)).toEqual(["B", "A"]);
  });
});

describe("the saved scorecard", () => {
  const base = { sessionId: "s", model: "m", judgedAt: "2026-01-05T11:00:00.000Z", overallScore: 3 };

  it("holds the detailed feedback with quotes and links", () => {
    const report = {
      ...base,
      dimensions: [{ name: "Scalability", score: 3, observations: [{ note: "Shows numbers.", quote: "about 40 writes a second", atMs: 305_000 }] }],
      runScores: [3, 4, 3],
      strengths: ["short"],
      improvements: ["short"],
      wentWell: [{ title: "Clear start", note: "You set targets.", quote: "my targets are", atMs: 60_000 }],
      toImprove: [{ title: "Cost", note: "It never came up.", how: "Name the biggest cost.", say: "The CDN costs most.", read: linksFor(["cost"]) }],
      strongAnswer: [{ point: "Survive losing the cache.", status: "missed" }],
    } as unknown as JudgeReport;
    const md = buildScorecard(session, report, "URL Shortener");
    expect(md).toContain("**Judging runs:** 3, 4, 3");
    expect(md).toMatch(/\*\*Clear start\.\*\* You set targets\. "my targets are" \(0?1:00\)/);
    expect(md).toContain("Next time: Name the biggest cost.");
    expect(md).toContain('You could say: "The CDN costs most."');
    expect(md).toContain(READING_LIST.cost.links[0].url);
    expect(md).toContain("**missed:** Survive losing the cache.");
    expect(md).not.toContain("## Strengths");
  });

  it("still writes reports saved before the detailed feedback", () => {
    const report = {
      ...base,
      dimensions: [{ name: "Scalability", score: 3, observations: ["Good sharding."] }],
      strengths: ["Clear API"],
      improvements: ["Talk about caching"],
    } as unknown as JudgeReport;
    const md = buildScorecard(session, report, "URL Shortener");
    expect(md).toContain("- Good sharding.");
    expect(md).toContain("- Clear API");
    expect(md).toContain("- Talk about caching");
    expect(md).not.toContain("What went wrong, and how to improve");
  });
});
