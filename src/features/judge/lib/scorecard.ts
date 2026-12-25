// A Markdown scorecard for one interview, saved to a git repo you choose
// by the local server, which commits and pushes it with your own git.

import { LOCAL_AI } from "../../../shared/lib/ai/localMode";
import { isLowLevelDesign, runSummary } from "../../../entities/coding";
import { themeOf } from "../../../entities/leadership";
import { personalityLabels } from "../../../entities/personality";
import type { JudgeObservation, JudgeReport, RecordingSession } from "../../../entities/recording";
import { EXTENSION_MINUTES } from "../../../entities/recording/model/types";
import { formatDuration } from "../../../shared/utils/utils";

export type ScorecardStatus = { completed: boolean; reason: string };

/** Completed means it ran to (most of) the planned time and wasn't cut short. */
export function scorecardStatus(session: RecordingSession): ScorecardStatus {
  const meta = session.interview;
  if (!meta) return { completed: true, reason: "Completed" };
  const plannedMs = meta.baseMinutes * 60_000;
  const minutes = Math.round(session.durationMs / 60_000);
  if (meta.savedAfterInterruption) {
    return { completed: false, reason: `Not completed: saved after an interruption at ${minutes} of ${meta.baseMinutes} minutes` };
  }
  if (session.durationMs < plannedMs * 0.8) {
    return { completed: false, reason: `Not completed: stopped at ${minutes} of ${meta.baseMinutes} minutes` };
  }
  return { completed: true, reason: "Completed" };
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "interview"
  );
}

/** Same session, same file: a resumed and finished session updates its scorecard. */
export function scorecardFileName(session: RecordingSession, title: string): string {
  const date = session.startedAt.slice(0, 10);
  return `${date}-${slug(title)}-${session.sessionId.slice(0, 8)}.md`;
}

/** On one line, without what a long pasted request would do to a list. */
function shorten(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 200 ? `${line.slice(0, 200)}…` : line;
}

/** ` "the words" (12:30)`, or nothing when a claim has no quote. */
function quoted({ quote, atMs }: JudgeObservation): string {
  return quote ? ` "${quote}"${atMs !== undefined ? ` (${formatDuration(atMs)})` : ""}` : "";
}

export function buildScorecard(
  session: RecordingSession,
  report: JudgeReport,
  title: string,
  appName = "Solve Out Loud",
): string {
  const status = scorecardStatus(session);
  const meta = session.interview;
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push("");
  if (meta?.leadership) lines.push("- **Interview:** leadership round");
  const lowLevel = isLowLevelDesign(session.coding);
  if (session.coding) lines.push(`- **Interview:** ${lowLevel ? "low-level design" : "coding"} (Java)`);
  lines.push(`- **Date:** ${new Date(session.startedAt).toLocaleString()}`);
  lines.push(`- **Status:** ${status.reason}`);
  lines.push(`- **Target level:** ${report.targetLevel ?? "not set"}`);
  if (report.personality) lines.push(`- **Interviewer:** ${personalityLabels[report.personality]}`);
  lines.push(
    `- **${status.completed ? "Overall score" : "Score so far"}:** ${report.overallScore}/5 (3 = meets the bar for the target level)`,
  );
  if (report.levelVerdict && !meta?.leadership) lines.push(`- **Verdict:** ${report.levelVerdict}`);
  if (report.runScores) lines.push(`- **Judging runs:** ${report.runScores.join(", ")} (the score is the middle one)`);
  lines.push(`- **Duration:** ${formatDuration(session.durationMs)}`);
  if (meta) {
    lines.push(
      `- **Time:** planned ${meta.baseMinutes} min, ${meta.extensions} of 2 extensions used (${meta.extensions * EXTENSION_MINUTES} extra min)`,
    );
    if (!meta.leadership) lines.push(`- **${lowLevel ? "Change" : session.coding ? "Follow-up" : "Curveball"}:** ${meta.curveball ? meta.curveball.text : "none"}`);
  }
  if (meta?.leadership) {
    // The stories are about real people, so they stay out of git: no question, quote or written feedback.
    const told = report.stories ?? [];
    if (told.length) lines.push("", "## Stories", "", "| Themes | Would it hold up |", "|---|---|");
    for (const s of told) lines.push(`| ${s.themes.map((id) => themeOf(id).title).join(", ")} | ${s.strength}/5 |`);
    lines.push("", "## Scores", "", "| Area | Score |", "|---|---|");
    for (const d of report.dimensions) lines.push(`| ${d.name} | ${d.score}/5 |`);
    lines.push("", "The stories, quotes and written feedback are only in Solve Out Loud, on your computer.", "", `_Saved by ${appName} on ${new Date().toLocaleString()}._`, "");
    return lines.join("\n");
  }
  if (session.question) {
    lines.push("");
    lines.push("## Question");
    lines.push("");
    lines.push(session.question.trim());
  }
  if (meta?.curveball && session.coding?.problem.change) {
    lines.push("", "## The change", "", session.coding.problem.change.statement);
  }
  if (session.coding) {
    const lastRun = [...session.events].reverse().find((e) => e.run)?.run;
    lines.push("", "## Final code", "", "```java", session.coding.code.trimEnd(), "```", "");
    const asked = session.events.filter((e) => e.action === "partner_asked");
    if (asked.length) {
      lines.push(`You asked your AI partner ${asked.length} ${asked.length === 1 ? "thing" : "things"}:`, "");
      for (const e of asked) lines.push(`- ${e.elapsedMs !== undefined ? `(${formatDuration(e.elapsedMs)}) ` : ""}${shorten(e.summary)}`);
      lines.push("");
    }
    lines.push(lastRun ? `Last run: ${runSummary(lastRun)}.` : "The code wasn't run.");
  }
  if (report.wentWell?.length) {
    lines.push("");
    lines.push("## What went well");
    lines.push("");
    for (const w of report.wentWell) lines.push(`- **${w.title}.** ${w.note}${quoted(w)}`);
  }
  if (report.toImprove?.length) {
    lines.push("");
    lines.push("## What went wrong, and how to improve");
    lines.push("");
    lines.push("The first three matter most next time.");
    lines.push("");
    report.toImprove.forEach((item, i) => {
      lines.push(`${i + 1}. **${item.title}.** ${item.note}${quoted(item)}`);
      lines.push(`   - Next time: ${item.how}`);
      if (item.say) lines.push(`   - You could say: "${item.say}"`);
      if (item.read.length) lines.push(`   - Read: ${item.read.map((l) => `[${l.title}](${l.url}) (${l.source})`).join("; ")}`);
    });
  }
  lines.push("");
  lines.push("## Scores");
  lines.push("");
  lines.push("| Area | Score |");
  lines.push("|---|---|");
  for (const d of report.dimensions) lines.push(`| ${d.name} | ${d.score}/5 |`);
  for (const d of report.dimensions) {
    lines.push("");
    lines.push(`### ${d.name}: ${d.score}/5`);
    lines.push("");
    if (d.unproven) lines.push("- (No quote for this score checked out.)");
    for (const o of d.observations ?? []) {
      lines.push(typeof o === "string" ? `- ${o}` : `- ${o.note}${quoted(o)}`);
    }
  }
  if (report.strongAnswer?.length) {
    lines.push("");
    lines.push("## Compared with a strong answer");
    lines.push("");
    for (const p of report.strongAnswer) lines.push(`- **${p.status}:** ${p.point}`);
  }
  // Reports from before the detailed feedback have these two short lists instead.
  if (!report.toImprove && report.strengths?.length) {
    lines.push("");
    lines.push("## Strengths");
    lines.push("");
    for (const s of report.strengths) lines.push(`- ${s}`);
  }
  if (!report.toImprove && report.improvements?.length) {
    lines.push("");
    lines.push("## To improve");
    lines.push("");
    for (const s of report.improvements) lines.push(`- ${s}`);
  }
  lines.push("");
  lines.push(`_Saved by ${appName} on ${new Date().toLocaleString()}._`);
  lines.push("");
  return lines.join("\n");
}

export type ScorecardResult = { written: boolean; pushed: boolean; file?: string; error?: string };

export async function saveScorecardToRepo(
  session: RecordingSession,
  report: JudgeReport,
  title: string,
  options: { repoPath: string; folder: string; appName?: string },
): Promise<ScorecardResult> {
  if (!LOCAL_AI) return { written: false, pushed: false, error: "Only available when running locally" };
  const status = scorecardStatus(session);
  const response = await fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      repoPath: options.repoPath,
      folder: options.folder,
      fileName: scorecardFileName(session, title),
      markdown: buildScorecard(session, report, title, options.appName),
      message: `Interview feedback: ${title} (${status.completed ? "completed" : "not completed"}, ${report.overallScore}/5)`,
    }),
  });
  const data = (await response.json().catch(() => ({}))) as Partial<ScorecardResult> & { error?: string };
  if (!response.ok) return { written: false, pushed: false, error: data.error || `Error ${response.status}` };
  return { written: Boolean(data.written), pushed: Boolean(data.pushed), file: data.file, error: data.error };
}
