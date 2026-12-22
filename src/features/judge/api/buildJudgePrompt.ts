import type { ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import type { RecordingSession } from "../../../entities/recording";
import { normalizeTargetLevel, targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";

const LEVEL_BARS: Record<TargetLevel, string> = {
  senior: `Senior Engineer bar: a sound, working design with clear components and data flow, sensible estimates, correct use of common building blocks (caches, queues, replicas, partitioning), and solid depth on at least one critical component. They should name the main failure modes and basic monitoring. Strategic, org-level or cost trade-offs are a plus, not required.`,
  staff: `Staff Engineer bar: everything at Senior, plus they find the crux early, drive the conversation without prompting, weigh several real alternatives with clear reasons, and go deep on the hardest parts. They should cover reliability (SLOs, failure handling, graceful degradation), operability, cost and security without being asked, and explain how the design evolves over time.`,
  principal: `Principal Engineer / Architect bar: everything at Staff, plus technical strategy. They frame the problem and its business constraints, make and defend big architectural bets, think about multi-region, data consistency and migration paths, platform reuse across teams, long-term evolution, cost at scale, and security/compliance. They lead through ambiguity and set direction rather than react to questions.`,
  em: `Engineering Manager bar: a sound design at roughly Senior Engineer technical depth, plus delivery and organisational judgment. They lead the discussion through ambiguous requirements, prioritise what matters, and make pragmatic calls: build vs buy, a phased rollout or MVP first, risk and how to reduce it, team ownership boundaries, operational readiness (on-call, monitoring, SLOs), and cost. Communication and structure matter a lot.`,
  "senior-em": `Senior Engineering Manager bar: everything at Engineering Manager, at a larger scale. They reason about multiple teams and services, ownership and interfaces between teams, sequencing and dependencies across a roadmap, staffing and risk trade-offs, build vs buy and vendor risk, reliability and incident processes, cost and compliance, and how they'd align stakeholders. Technical depth can be lighter than Staff but must be credible.`,
};

type ExtraDimension = { name: string; description: string };

function extraDimensions(level: TargetLevel, session: RecordingSession): ExtraDimension[] {
  const dims: ExtraDimension[] = [
    {
      name: "Pacing & Time Management",
      description:
        "Using the timestamps, how did they split time across requirements, estimates, high-level design, deep dive and wrap-up against the planned length? Did they finish within time? Count any time extensions against them.",
    },
    {
      name: "Reliability & Operations",
      description:
        "Did they define availability/latency targets (SLOs), handle failures (retries, timeouts, redundancy, failover, graceful degradation), and explain how they'd monitor, alert and operate the system?",
    },
    {
      name: "Cost & Security",
      description:
        "Did they consider cost drivers and cheaper alternatives, and security and privacy (authentication, abuse and rate limiting, data protection, compliance) where relevant?",
    },
    {
      name: "Ambiguity & Leadership",
      description:
        "Did they drive the conversation, turn vague requirements into clear priorities, make decisions with incomplete information, and check in with the interviewer at the right moments? How much did they rely on the interviewer's hints?",
    },
  ];
  if (session.interview?.curveball) {
    dims.push({
      name: "Adapting to the Curveball",
      description:
        "When the interviewer changed the requirements mid-interview, did they assess the impact calmly, identify what breaks, and adapt the design with clear trade-offs?",
    });
  }
  if (level === "em" || level === "senior-em") {
    dims.push({
      name: "Delivery & Org Judgment",
      description:
        "Did they make team- and org-level calls: build vs buy, a phased rollout or MVP, risks and how to reduce them, team ownership boundaries, dependencies and sequencing, operational readiness?",
    });
  }
  if (level === "principal" || level === "staff") {
    dims.push({
      name: "Technical Strategy",
      description:
        "Did they think beyond the immediate design: long-term evolution, migration paths, platform reuse across teams, big architectural bets and their risks?",
    });
  }
  return dims;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function buildEventTimeline(session: RecordingSession): string {
  const events = session.events;
  const maxEvents = 200;
  const keep = 50;

  if (events.length <= maxEvents) {
    return events
      .map((e) => {
        const elapsed = e.elapsedMs != null ? formatElapsed(e.elapsedMs) : "??:??";
        return `${String(e.seq).padStart(4)}  ${elapsed}  ${e.action.padEnd(20)} ${e.summary}`;
      })
      .join("\n");
  }

  const first = events.slice(0, keep);
  const middle = events.slice(keep, events.length - keep);
  const last = events.slice(events.length - keep);

  const lines: string[] = [];
  for (const e of first) {
    const elapsed = e.elapsedMs != null ? formatElapsed(e.elapsedMs) : "??:??";
    lines.push(`${String(e.seq).padStart(4)}  ${elapsed}  ${e.action.padEnd(20)} ${e.summary}`);
  }
  lines.push(`  ... (${middle.length} events omitted — summarized below) ...`);
  lines.push(
    `  Middle summary: ${middle.filter((e) => e.action === "speech").length} speech events, ${middle.filter((e) => e.action !== "speech").length} drawing events`,
  );
  for (const e of last) {
    const elapsed = e.elapsedMs != null ? formatElapsed(e.elapsedMs) : "??:??";
    lines.push(`${String(e.seq).padStart(4)}  ${elapsed}  ${e.action.padEnd(20)} ${e.summary}`);
  }

  return lines.join("\n");
}

function buildFinalSceneSummary(session: RecordingSession): string {
  const elements = session.finalScene.elements;
  if (elements.length === 0) return "(no elements)";

  const byType: Record<string, number> = {};
  const textContents: string[] = [];

  for (const el of elements) {
    const type = el.type || "unknown";
    byType[type] = (byType[type] || 0) + 1;

    if (type === "text" && el.text) {
      const text = String(el.text).slice(0, 80);
      const x = Math.round(el.x);
      const y = Math.round(el.y);
      textContents.push(`  - "${text}" at (${x}, ${y})`);
    }
  }

  const typeSummary = Object.entries(byType)
    .map(([t, c]) => `${c} ${t}`)
    .join(", ");

  const lines = [`Elements (${elements.length} total): ${typeSummary}`];
  if (textContents.length > 0) {
    lines.push("Text elements:");
    lines.push(...textContents);
  }

  return lines.join("\n");
}

function buildChatSummary(session: RecordingSession): string {
  const chat = session.chatHistory ?? [];
  if (chat.length === 0) return "(the candidate didn't use the interviewer chat)";
  return chat
    .slice(-60)
    .map((m) => {
      const who = m.role === "user" ? "Candidate" : "Interviewer";
      const when = m.elapsedMs ? formatElapsed(m.elapsedMs) : "--:--";
      return `${when}  ${who}: ${m.text.replace(/\s+/g, " ").slice(0, 400)}`;
    })
    .join("\n");
}

export function buildJudgePrompt(session: RecordingSession, targetLevel?: TargetLevel): ChatMessage[] {
  const level = normalizeTargetLevel(targetLevel);
  const levelLabel = targetLevelLabels[level];
  const extras = extraDimensions(level, session);
  const meta = session.interview;
  const clockLines = meta
    ? [
        `- Planned length: ${meta.baseMinutes} minutes`,
        `- Time extensions used: ${meta.extensions} of 2 (45 minutes each); allowed time ${meta.baseMinutes + meta.extensions * 45} minutes`,
        meta.curveball
          ? `- Curveball at ${formatElapsed(meta.curveball.atMs)} (interview clock): "${meta.curveball.text}"`
          : "- No curveball was given",
      ].join("\n")
    : "- No interview clock data (older recording)";
  const extraList = extras
    .map((d, i) => `${9 + i}. ${d.name} — ${d.description}`)
    .join("\n");
  const durationMin = Math.floor(session.durationMs / 60000);
  const durationSec = Math.floor((session.durationMs % 60000) / 1000);
  const durationStr = `${durationMin}m ${durationSec}s`;

  const systemMessage = `You are a senior system design interviewer evaluating a candidate's high-level design (HLD) interview performance.

You are given a recording of the candidate's drawing and verbal explanations on an Excalidraw canvas.

The recording contains two types of events:
- Drawing events: element creation, movement, resizing, text editing, etc.
- Speech events: what the candidate said.

The candidate is interviewing for: ${levelLabel}.
${LEVEL_BARS[level]}

Grade every dimension against this level's bar, not an absolute scale: 3 means "meets the ${levelLabel} bar", 4 "above it", 5 "well above it", 2 "below it", 1 "far below it". A design that would be fine for a more junior role can still score 2 here.

Evaluate the candidate on these ${8 + extras.length} dimensions:

1. Requirements & Scope — Did they identify functional and non-functional requirements? Did they proactively scope out what is NOT being built? Did they clarify ambiguity before diving in?
2. Problem Navigation — How did they flow through the design? Did they identify the hardest part (the crux) early? Was their ordering of decisions logical?
3. High-Level Architecture — Is the overall structure sound? Are major components identified with clear responsibilities? Does the data flow make sense end-to-end?
4. Tradeoffs & Reasoning — Did they consider alternatives? Did they explain pros/cons and justify their choices with clear reasoning?
5. Deep Dives — Did they go deep on the critical-path components? Did they demonstrate technical depth where it mattered most?
6. Scalability — Did they address how the system grows? Caching, load balancing, partitioning, CDN usage, etc.
7. Data & API Design — Is the data model appropriate? Are API contracts well-defined? Did they consider failure modes?
8. Communication — Did they articulate their thinking clearly for a future viewer? Did they explain their reasoning out loud as they drew, or did they go silent? Did they use analogies or simple language to make complex ideas accessible?
${extraList}

Use the interviewer chat (if any) as evidence too: what they asked, how they responded to pushback, and whether they needed hints.

For each dimension, provide:
- A score from 1 to 5
- Observations — each one captures a specific moment from the recording and explains its impact on this dimension

Be evidence-based. Quote the candidate's actual actions. When something is missing, note that "at no point did the candidate address X" rather than assuming they thought about it.

Then give:
- Overall score (1-5), against the ${levelLabel} bar
- Level verdict: one sentence, starting with "Strong hire", "Hire", "Leans hire", "Leans no hire" or "No hire", then "at ${levelLabel}", then the main reason
- Strengths — list all notable strengths with specific evidence
- Improvements — list all areas for improvement with concrete examples of what to say/do instead
Be constructive. Frame improvements as "next time, try X" rather than just listing failures.

Respond in valid JSON matching this schema:
{
  "dimensions": [
    { "name": string, "score": number, "observations": [string, string, ...] }
  ],
  "overallScore": number,
  "levelVerdict": string,
  "strengths": [string, string, ...],
  "improvements": [string, string, ...]
}`;

  const userMessage = `## Session: ${session.canvasName || "Untitled"}

- Target level: ${levelLabel}
- Question: ${session.question ? session.question.slice(0, 600) : "(not recorded)"}
- Duration: ${durationStr}
${clockLines}
- Total events: ${session.eventCount}
- Started: ${session.startedAt}
- Ended: ${session.endedAt}

## Event Timeline

${buildEventTimeline(session)}

## Final Scene

${buildFinalSceneSummary(session)}

## Interviewer Chat

${buildChatSummary(session)}

Based on the above, provide your evaluation in the required JSON format.`;

  return [
    { role: "system", content: systemMessage },
    { role: "user", content: userMessage },
  ];
}
