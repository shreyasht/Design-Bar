// Turns several judging runs of the same interview into one report. Each score
// is the middle one, so a single generous or harsh run can't swing it.

import type { JudgeDimension, JudgeObservation, StrongAnswerPoint, ToImprove, WentWell } from "../../../entities/recording";
import type { ToldStory } from "../../../entities/leadership";
import { linksFor } from "../model/readingList";
import { EvidenceChecker, type RawObservation } from "./evidence";
import { readStories } from "./stories";
import { words } from "./textMatch";
import { allLines, type Interview } from "./timeline";

/** One run's reply, tidied, with every claim checked against the recording. */
export type JudgeRun = {
  dimensions: { name: string; score: number; observations: JudgeObservation[] }[];
  overallScore: number;
  levelVerdict?: string;
  wentWell: WentWell[];
  toImprove: ToImprove[];
  strongAnswer: StrongAnswerPoint[];
  /** Only in a leadership round. */
  stories: ToldStory[];
  removedClaims: number;
};

const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((v) => v && typeof v === "object") : [];
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const key = (name: string) => words(name).join(" ");

function toScore(value: unknown): number | undefined {
  const n = Math.round(Number(value));
  return value !== null && value !== "" && n >= 1 && n <= 5 ? n : undefined;
}

/** Reads one reply. Throws when it isn't a usable scorecard. */
export function readRun(raw: Record<string, unknown>, interview: Interview, areas: string[], points: string[]): JudgeRun {
  const overallScore = toScore(raw.overallScore);
  const checker = new EvidenceChecker(interview);
  let removedClaims = 0;
  /** Keeps the claims that hold up and counts the ones that don't. */
  const checked = <T>(claims: Record<string, unknown>[], keep: (proof: JudgeObservation, claim: Record<string, unknown>) => T | undefined): T[] =>
    claims.flatMap((claim) => {
      const proof = checker.check(claim as RawObservation);
      if (!proof) removedClaims++;
      return (proof && keep(proof, claim)) ?? [];
    });
  const dimensions = areas.flatMap((name) => {
    const found = list(raw.dimensions).find((d) => key(text(d.name)) === key(name));
    const score = toScore(found?.score);
    if (!found || score === undefined) return [];
    return [{ name, score, observations: checked(list(found.observations), (proof) => proof) }];
  });
  if (overallScore === undefined || dimensions.length === 0) {
    throw new Error("Invalid judge response: missing required fields (dimensions, overallScore)");
  }
  const lines = new Map(allLines(interview).map((l) => [l.ref, l]));
  const strongAnswer = list(raw.strongAnswer).flatMap((p): StrongAnswerPoint[] => {
    const point = points[Number(p.point) - 1];
    const status = text(p.status);
    if (!point || (status !== "covered" && status !== "partly" && status !== "missed")) return [];
    const atMs = status === "missed" ? undefined : lines.get(text(p.line))?.atMs;
    return [{ point, status, ...(atMs !== undefined && { atMs }) }];
  });
  const wentWell = checked(list(raw.wentWell), (proof, c): WentWell | undefined =>
    text(c.title) ? { ...proof, title: text(c.title), ...(text(c.short) && { short: text(c.short) }) } : undefined,
  );
  const toImprove = checked(list(raw.toImprove), (proof, c): ToImprove | undefined =>
    text(c.title) && text(c.how)
      ? {
          ...proof,
          title: text(c.title),
          ...(text(c.short) && { short: text(c.short) }),
          how: text(c.how),
          ...(text(c.say) && { say: text(c.say) }),
          read: linksFor((Array.isArray(c.read) ? c.read : []).map(text)),
        }
      : undefined,
  );
  return { dimensions, overallScore, levelVerdict: text(raw.levelVerdict) || undefined, wentWell, toImprove, strongAnswer, stories: readStories(raw.stories, checker), removedClaims };
}

/** The middle value. With an even number of runs, the lower of the two in the middle. */
export function middle(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

const STATUS = ["missed", "partly", "covered"] as const;

export type CombinedRuns = {
  dimensions: JudgeDimension[];
  overallScore: number;
  runScores: number[];
  levelVerdict?: string;
  wentWell: WentWell[];
  toImprove: ToImprove[];
  strongAnswer: StrongAnswerPoint[];
  stories?: ToldStory[];
  removedClaims: number;
};

export function combineRuns(runs: JudgeRun[], areas: string[], points: string[]): CombinedRuns {
  const dimensions = areas.flatMap((name): JudgeDimension[] => {
    const all = runs.flatMap((r) => r.dimensions.find((d) => d.name === name) ?? []);
    if (all.length === 0) return [];
    // A score with no claim that checks out doesn't count, unless no run has a better one.
    const proven = all.filter((d) => d.observations.length > 0);
    const counted = proven.length > 0 ? proven : all;
    const score = middle(counted.map((d) => d.score));
    // Show the reasons of a run that gave this very score, the one with the most to show for it.
    const reasons = counted
      .filter((d) => d.score === score)
      .sort((a, b) => b.observations.length - a.observations.length)[0].observations;
    return [
      { name, score, observations: reasons, runScores: counted.map((d) => d.score), ...(proven.length === 0 && { unproven: true }) },
    ];
  });

  const overallScore = middle(runs.map((r) => r.overallScore));
  // The words come from one run, so they read as one voice: the one closest to the
  // combined scores, preferring runs with at least three things to improve that hold up.
  const gap = (r: JudgeRun) =>
    dimensions.reduce((sum, d) => sum + Math.abs((r.dimensions.find((x) => x.name === d.name)?.score ?? 0) - d.score), 0);
  const short = (r: JudgeRun) => Number(r.toImprove.length < 3);
  const voice = runs.filter((r) => r.overallScore === overallScore).sort((a, b) => short(a) - short(b) || gap(a) - gap(b))[0];

  const strongAnswer = points.flatMap((point): StrongAnswerPoint[] => {
    const votes = runs.flatMap((r) => r.strongAnswer.find((p) => p.point === point) ?? []);
    if (votes.length === 0) return [];
    const status = STATUS[middle(votes.map((v) => STATUS.indexOf(v.status)))];
    return [votes.filter((v) => v.status === status).sort((a, b) => Number(a.atMs === undefined) - Number(b.atMs === undefined))[0]];
  });

  const stories = voice.stories.length ? voice.stories : ([...runs].sort((a, b) => b.stories.length - a.stories.length)[0].stories);
  return {
    dimensions,
    overallScore,
    runScores: runs.map((r) => r.overallScore),
    levelVerdict: voice.levelVerdict,
    wentWell: voice.wentWell,
    toImprove: voice.toImprove,
    strongAnswer,
    ...(stories.length > 0 && { stories }),
    removedClaims: runs.reduce((n, r) => n + r.removedClaims, 0),
  };
}
