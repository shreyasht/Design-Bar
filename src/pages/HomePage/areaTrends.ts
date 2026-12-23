import type { JudgeReport } from "../../entities/recording";

export type JudgedInterview = {
  /** When the interview took place, so judging it again later doesn't move it. */
  date: string;
  title: string;
  report: JudgeReport;
};

export type AreaPoint = {
  date: string;
  title: string;
  score: number;
  /** Scored before the judge worked from checked quotes, so not quite comparable. */
  olderJudge: boolean;
};

export type AreaTrend = { name: string; points: AreaPoint[]; latest: number; previous?: number };

/** Each area's score over time, the ones to work on first: lowest recent average at the top. */
export function areaTrends(interviews: JudgedInterview[]): AreaTrend[] {
  const areas = new Map<string, AreaPoint[]>();
  for (const { date, title, report } of [...interviews].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const d of report.dimensions ?? []) {
      if (typeof d.score !== "number") continue;
      areas.set(d.name, [...(areas.get(d.name) ?? []), { date, title, score: d.score, olderJudge: !report.runScores }]);
    }
  }
  const recent = (points: AreaPoint[]) => {
    const last = points.slice(-3);
    return last.reduce((sum, p) => sum + p.score, 0) / last.length;
  };
  return [...areas]
    .map(([name, points]) => ({
      name,
      points,
      latest: points[points.length - 1].score,
      previous: points[points.length - 2]?.score,
    }))
    .sort((a, b) => recent(a.points) - recent(b.points) || a.name.localeCompare(b.name));
}
