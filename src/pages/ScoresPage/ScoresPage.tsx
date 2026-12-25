import { useMemo } from "react";
import { ChevronLeft } from "lucide-react";
import { useInterviews, type JudgedInterview, type ScorePoint } from "../../processes/interview";
import { Button } from "../../shared/components/ui/button";
import { KindTabs, useInterviewKind } from "../../widgets/KindTabs";
import { areaTrends, type AreaTrend } from "./areaTrends";

function ScoreChart({ points }: { points: ScorePoint[] }) {
  if (points.length === 0) {
    return <p className="home-empty">Your scores show up here after the judge scores an interview.</p>;
  }
  const width = 640;
  const height = 180;
  const pad = { left: 28, right: 12, top: 12, bottom: 26 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (score: number) => pad.top + innerH - ((score - 1) / 4) * innerH;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  return (
    <svg className="home-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Interview scores over time">
      {[1, 2, 3, 4, 5].map((s) => (
        <g key={s}>
          <line x1={pad.left} x2={width - pad.right} y1={y(s)} y2={y(s)} className="home-chart-grid" />
          <text x={pad.left - 8} y={y(s) + 4} className="home-chart-label" textAnchor="end">
            {s}
          </text>
        </g>
      ))}
      <line x1={pad.left} x2={width - pad.right} y1={y(3)} y2={y(3)} className="home-chart-bar" />
      <defs>
        <linearGradient id="home-chart-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="home-chart-fill-top" />
          <stop offset="1" className="home-chart-fill-bottom" />
        </linearGradient>
      </defs>
      <path d={`${path} L${x(points.length - 1).toFixed(1)},${y(1)} L${x(0).toFixed(1)},${y(1)} Z`} className="home-chart-area" />
      <path d={path} className="home-chart-line" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.score)} r={4.5} className="home-chart-dot">
            <title>{`${p.title}: ${p.score}/5 on ${new Date(p.date).toLocaleDateString()}`}</title>
          </circle>
          <text x={x(i)} y={height - 8} className="home-chart-label" textAnchor="middle">
            {new Date(p.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** One area's scores as a small line, on the same 1 to 5 scale as every other area. */
function AreaChart({ trend }: { trend: AreaTrend }) {
  const { name, points, latest, previous } = trend;
  const width = 200;
  const height = 56;
  const pad = 7;
  const x = (i: number) => (points.length === 1 ? width / 2 : pad + (i / (points.length - 1)) * (width - 2 * pad));
  const y = (score: number) => height - pad - ((score - 1) / 4) * (height - 2 * pad);
  const change = previous === undefined || previous === latest ? "" : latest > previous ? `up from ${previous}` : `down from ${previous}`;
  return (
    <li className="home-area">
      <div className="home-area-head">
        <span className="home-area-name">{name}</span>
        <span className="home-area-score">
          {latest}/5 {change ? <span className="home-area-change">{change}</span> : null}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${name}: ${points.map((p) => p.score).join(", ")} out of 5`}>
        <line x1={0} x2={width} y1={y(3)} y2={y(3)} className="home-chart-bar" />
        <path d={points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ")} className="home-chart-line" />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.score)} r={4} className={p.olderJudge ? "home-chart-dot home-chart-dot--older" : "home-chart-dot"}>
            <title>{`${p.title}: ${p.score}/5 on ${new Date(p.date).toLocaleDateString()}${p.olderJudge ? " (earlier judge)" : ""}`}</title>
          </circle>
        ))}
      </svg>
    </li>
  );
}

function AreaCharts({ judged }: { judged: JudgedInterview[] }) {
  const trends = useMemo(() => areaTrends(judged), [judged]);
  if (trends.length === 0) return <p className="home-empty">Each area gets its own line here after the judge scores an interview.</p>;
  return (
    <>
      <p className="home-hint">
        The areas to work on come first. The dashed line is 3, the bar for your target level.
        {trends.some((t) => t.points.some((p) => p.olderJudge))
          ? " Hollow dots are from the earlier judge: open that recording and choose Judge again to compare fairly."
          : ""}
      </p>
      <ul className="home-areas">
        {trends.map((t) => (
          <AreaChart key={t.name} trend={t} />
        ))}
      </ul>
    </>
  );
}

/** How you're doing: your scores over time and by area, one kind of interview at a time. */
export function ScoresPage({ onGoHome }: { onGoHome: () => void }) {
  const { all, error } = useInterviews();
  const [kind, chooseKind] = useInterviewKind();
  const data = all?.[kind];
  const stats = useMemo(() => {
    const rows = data?.rows ?? [];
    const scores = (data?.points ?? []).map((p) => p.score);
    const last5 = scores.slice(-5);
    return {
      completed: rows.filter((r) => r.status === "completed").length,
      total: rows.length,
      average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : undefined,
      recent: last5.length ? last5.reduce((a, b) => a + b, 0) / last5.length : undefined,
      best: scores.length ? Math.max(...scores) : undefined,
    };
  }, [data]);

  return (
    <div className="home-page" data-kind={kind}>
      <header className="home-header">
        <h1>Scores</h1>
        <div className="home-header-actions">
          <Button variant="outline" onClick={onGoHome}>
            <ChevronLeft size={15} /> Home
          </Button>
        </div>
      </header>

      {error ? <p className="home-error">{error}</p> : null}
      <KindTabs kind={kind} onChoose={chooseKind} />

      <section className="home-stats">
        <div className="home-stat">
          <span className="home-stat-value">
            {stats.completed}/{stats.total}
          </span>
          <span className="home-stat-label">Interviews completed</span>
        </div>
        <div className="home-stat">
          <span className="home-stat-value">{stats.recent != null ? stats.recent.toFixed(1) : "–"}</span>
          <span className="home-stat-label">Average of last 5 scores</span>
        </div>
        <div className="home-stat">
          <span className="home-stat-value">{stats.average != null ? stats.average.toFixed(1) : "–"}</span>
          <span className="home-stat-label">Average score overall</span>
        </div>
        <div className="home-stat">
          <span className="home-stat-value">{stats.best ?? "–"}</span>
          <span className="home-stat-label">Best score</span>
        </div>
      </section>

      <section className="home-card">
        <h2>Scores over time</h2>
        <p className="home-hint">3 means you met the bar for your target level.</p>
        {data ? <ScoreChart points={data.points} /> : <p className="home-empty">Loading…</p>}
      </section>

      <section className="home-card">
        <h2>Scores by area</h2>
        {data ? <AreaCharts judged={data.judged} /> : <p className="home-empty">Loading…</p>}
      </section>
    </div>
  );
}
