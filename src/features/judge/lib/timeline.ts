// The whole interview as numbered lines: everything said, typed, asked and
// drawn, in time order and split into phases. The judge reads these lines and
// cites them by number, so every citation can be checked (see evidence.ts).

import { isLowLevelDesign } from "../../../entities/coding";
import type { InteractionEvent, RecordingSession } from "../../../entities/recording";
import { buildSceneGraph, describeSceneGraph, type SceneGraph } from "../../../shared/lib/canvas/sceneGraph";
import { isAgentQuestion } from "../../../shared/lib/agentQuestion";
import { codeLines, finalCodeLines } from "./codeLines";
import { sharedInOrder, words } from "./textMatch";

export type LineSource = "candidate" | "interviewer" | "canvas" | "code" | "tests" | "partner";

export type Line = {
  /** "L12" for the interview, "D3" for the final diagram, "C5" for the final code. */
  ref: string;
  /** Interview clock. Missing for chat before the recording and for undated parts of the drawing. */
  atMs?: number;
  source: LineSource;
  /** Who the judge sees, e.g. "Interviewer (curveball)". */
  who: string;
  text: string;
};

export type Phase = { title: string; startMs: number; endMs: number; lines: Line[] };

export type Interview = {
  /** Chat from just before the recording started, if any. */
  before: Line[];
  phases: Phase[];
  /** The final diagram, or the final code in a coding interview. */
  diagram: { title: string; lines: Line[] }[];
  strokes: number;
};

export type Draft = Omit<Line, "ref">;

const MERGE_GAP_MS = 30_000;
const MERGE_WORDS = 90;
const DRAWING_BUCKET_MS = 30_000;
/** Chat this long before the recording still belongs to it (e.g. clarifying the question first). */
const BEFORE_MS = 15 * 60_000;

const INTERVIEWER: Partial<Record<InteractionEvent["action"], string>> = {
  interviewer_response: "Interviewer",
  interviewer_pacing: "Interviewer (clock)",
  interviewer_curveball: "Interviewer (curveball)",
  interviewer_nudge: "Interviewer (nudge)",
};

function talkLines(session: RecordingSession): { before: Draft[]; lines: Draft[] } {
  const lines: Draft[] = [];
  const speech: { atMs: number; text: string }[] = [];
  const spoken: Draft[] = []; // hands-free or push-to-talk turns, as the interviewer heard them
  for (const e of session.events) {
    const atMs = e.elapsedMs ?? 0;
    const text = e.summary.trim();
    if (!text) continue;
    const who = session.coding && e.action === "interviewer_curveball" ? (isLowLevelDesign(session.coding) ? CHANGE : FOLLOW_UP) : INTERVIEWER[e.action];
    if (who) lines.push({ atMs, source: "interviewer", who, text });
    else if (e.action === "recording_left" || e.action === "recording_resumed") lines.push({ atMs, source: "interviewer", who: "Clock", text });
    else if (e.action === "speech") speech.push({ atMs, text });
    else if (e.action === "partner_asked") lines.push({ atMs, source: "candidate", who: "Candidate to AI partner", text });
    else if (e.action === "partner_replied") lines.push({ atMs, source: "partner", who: "AI partner", text: text.replace(/\s*\n\s*/g, " | ") });
    else if (e.action === "candidate_question") {
      const [, how, said] = text.match(/^\[(voice|text)\]\s*([\s\S]*)$/) ?? [null, "text", text];
      if (how === "voice") spoken.push({ atMs, source: "candidate", who: "Candidate", text: said });
      else lines.push({ atMs, source: "candidate", who: "Candidate (typed)", text: said });
    }
  }

  // Without headphones the microphone also hears the interviewer. Those words aren't the candidate's.
  const asked = lines.filter((l) => l.source === "interviewer").map((l) => ({ atMs: l.atMs!, words: words(l.text) }));
  const isEcho = (s: { atMs: number; text: string }) => {
    const w = words(s.text);
    return (
      w.length >= 4 &&
      asked.some((a) => s.atMs > a.atMs - 20_000 && s.atMs < a.atMs + 60_000 && sharedInOrder(w, a.words) / w.length >= 0.85)
    );
  };
  const own = speech.filter((s) => !isEcho(s)).sort((a, b) => a.atMs - b.atMs);

  // The full recording also holds every spoken turn, so a turn is kept only if the transcript missed it.
  for (const turn of spoken) {
    const w = words(turn.text);
    const around = own.filter((s) => s.atMs > turn.atMs! - 150_000 && s.atMs < turn.atMs! + 10_000);
    if (sharedInOrder(w, around.flatMap((s) => words(s.text))) < w.length * 0.6) lines.push(turn);
  }

  // Chat saved with the recording but not logged as an event, and chat from just before it started.
  const before: Draft[] = [];
  const startedAt = Date.parse(session.startedAt);
  const logged = new Set([...lines, ...spoken].map((l) => words(l.text).join(" ")));
  for (const m of session.chatHistory ?? []) {
    const offset = Date.parse(m.timestamp) - startedAt;
    const draft: Draft =
      m.role === "user"
        ? { source: "candidate", who: "Candidate", text: m.text }
        : { source: "interviewer", who: "Interviewer", text: m.text };
    if (offset < 0) {
      if (offset >= -BEFORE_MS) before.push(draft);
    } else if (!logged.has(words(m.text).join(" "))) {
      const atMs = Math.min(offset, session.durationMs);
      if (offset <= session.durationMs + 60_000) lines.push({ ...draft, atMs });
    }
  }

  // Join short transcript pieces into sentences, unless someone else spoke in between.
  const breaks = lines.map((l) => l.atMs!).sort((a, b) => a - b);
  let last: { line: Draft; lastMs: number } | undefined;
  for (const s of own) {
    if (
      last &&
      s.atMs - last.lastMs <= MERGE_GAP_MS &&
      words(last.line.text).length < MERGE_WORDS &&
      !breaks.some((b) => b > last!.lastMs && b <= s.atMs)
    ) {
      last.line.text += ` ${s.text}`;
      last.lastMs = s.atMs;
    } else {
      last = { line: { atMs: s.atMs, source: "candidate", who: "Candidate", text: s.text }, lastMs: s.atMs };
      lines.push(last.line);
    }
  }
  return { before, lines };
}

/** When each element was first drawn. */
function drawnAt(session: RecordingSession): Map<string, number> {
  const times = new Map<string, number>();
  for (const e of session.events) {
    if (e.elementId && e.elapsedMs !== undefined && !times.has(e.elementId)) times.set(e.elementId, e.elapsedMs);
  }
  return times;
}

/** Drawing as lines like "drew API, Redis; connected API -> Redis", one per half minute. Moves and restyles are left out. */
function drawingLines(session: RecordingSession, graph: SceneGraph): Draft[] {
  const elements = new Map(session.finalScene.elements.map((el) => [el.id, el]));
  const described = new Map(describeSceneGraph(graph).flatMap((s) => s.items.map((i) => [`${s.title}:${i.id}`, i.text])));
  const nodeOf = (id: string) => {
    const el = elements.get(id);
    const groupId = el?.groupIds?.[el.groupIds.length - 1];
    return graph.nodes.find((n) => n.id === id || (groupId && n.id === groupId));
  };
  const buckets = new Map<number, string[]>();
  const told = new Set<string>();
  const add = (e: InteractionEvent, text: string) => {
    const key = Math.floor((e.elapsedMs ?? 0) / DRAWING_BUCKET_MS);
    const list = buckets.get(key) ?? [];
    if (!list.includes(text)) buckets.set(key, [...list, text]);
  };
  for (const e of session.events) {
    const id = e.elementId ?? "";
    if (e.action === "scene_cleared") add(e, "cleared the canvas");
    else if (e.action === "element_deleted") {
      add(e, `removed a ${e.elementType ?? "shape"} drawn earlier`);
    } else if (e.action === "text_edited") {
      const [, from, to] = e.summary.match(/^Edited text from "([\s\S]*)" to "([\s\S]*)"$/) ?? [];
      if (from?.trim() && to?.trim()) add(e, `changed "${from}" to "${to}"`);
    } else if (e.action === "element_created") {
      const node = nodeOf(id);
      const edge = described.get(`Connections:${id}`) ?? described.get(`Arrows with a loose end:${id}`);
      const note = described.get(`Text written on the canvas:${id}`);
      const what = node ? `drew ${node.label}` : edge ? `connected ${edge}` : note ? `wrote ${note}` : undefined;
      if (what && !told.has(node?.id ?? id)) {
        told.add(node?.id ?? id);
        add(e, what);
      }
    }
  }
  return [...buckets].map(([key, texts]) => ({
    atMs: key * DRAWING_BUCKET_MS,
    source: "canvas" as const,
    who: "Canvas",
    text: texts.join("; "),
  }));
}

// ---- phases ----

const FOLLOW_UP = "Interviewer (follow-up)";
const CHANGE = "Interviewer (change)";

type PhaseGuide = {
  title: string;
  /** When it usually happens, as a share of the interview. */
  share: [number, number];
  words: RegExp;
  /** Words that announce the phase, which count more. */
  opener: RegExp;
  /** What the lines that aren't talk count for in this phase. */
  activity?: Partial<Record<LineSource, number>>;
  /** The line that always starts this phase. */
  startsWith?: string;
};

const DESIGN_PHASES: PhaseGuide[] = [
  {
    title: "Requirements and scope",
    share: [0, 0.18],
    words:
      /\b(requirements?|functional|scope|clarif\w*|assum\w*|users? (?:can|should|need)|use cases?|should (?:we|it|i) support|features?|must have|constraints?|priorit\w*)\b/gi,
    opener: /\b(?:what (?:we're|we are) building|requirements|out of scope|in scope)\b/i,
  },
  {
    title: "Estimates",
    share: [0.18, 0.29],
    words:
      /\b(estimat\w*|envelope|qps|rps|per (?:second|day|month|year)|a (?:second|day)|\d+ ?(?:k|m|million|billion|thousand)|(?:tera|giga|peta)bytes?|[tgp]b|bandwidth|peak|daily active|dau|mau|capacity)\b/gi,
    opener: /\b(?:rough numbers|estimates|back of the envelope)\b/i,
  },
  {
    title: "High-level design",
    share: [0.29, 0.67],
    words:
      /\b(high.level|draw\w*|sketch\w*|diagram|components?|load balancer|database|endpoints?|schema|tables?|data model|goes to|talks to|calls? the|asks? the)\b/gi,
    opener: /\b(?:high.level design|(?:start|begin) drawing|sketch the)\b/i,
    activity: { canvas: 0.5 },
  },
  {
    title: "Deep dive",
    share: [0.67, 0.93],
    words:
      /\b(deep\w*|hot (?:key|spot|partition)s?|shard\w*|partition\w*|replica\w*|consisten\w*|invalidat\w*|idempoten\w*|race|lock\w*|failover|fails?|failures?|retr(?:y|ies)|back.?off|trade.?offs?|riskiest|hash\w*|index\w*|goes down|breaks?|p99|what happens (?:if|when))\b/gi,
    opener: /\b(?:deep dive|go(?:ing)? deep)\b/i,
  },
  {
    title: "Wrap-up",
    share: [0.93, 1],
    words:
      /\b(wrap\w* up|sum(?:marise|marize| up)|summary|more time|next steps|finally|that's my design|conclude|we're at time|minutes left)\b/gi,
    opener: /\b(?:wrap(?:ping)? up|to sum(?:marise|marize| up)|sum it up|we're at time)\b/i,
  },
];

/** On an agent problem, going deep sounds different. */
const AGENT_PHASES = DESIGN_PHASES.map((phase): PhaseGuide =>
  phase.title === "Deep dive"
    ? {
        ...phase,
        words: new RegExp(
          `${phase.words.source}|${/\b(prompt|approv\w*|inject\w*|instructions|permissions?|access|worst|evals?|evaluat\w*|test(?:s| set)|trac(?:es?|ing)|memory|context|loops?|stuck|twice|times? out|hallucinat\w*|invented|wrong|guardrails?|sandbox\w*|token)\b/.source}`,
          "gi",
        ),
      }
    : phase,
);

const CODING_PHASES: PhaseGuide[] = [
  {
    title: "Understanding the question",
    share: [0, 0.14],
    words: /\b(can (?:it|there|the|we|i)|what if|is it|are (?:the|there)|assum\w*|clarif\w*|so (?:i|we) need|asking|example|input|return|guaranteed|allowed|limits?)\b/gi,
    opener: /\b(?:in my own words|let me make sure|just to clarify|the question is)\b/i,
  },
  {
    title: "Approach",
    share: [0.14, 0.3],
    words: /\b(approach|idea|brute.force|naive|instead|could (?:use|sort|keep|store)|i'd (?:use|keep|go)|trade.?offs?|faster|n squared|log n|linear|complexity|memory)\b/gi,
    opener: /\b(?:my (?:approach|idea|plan)|brute.force|the simplest way|walk (?:me|you) through (?:your|my) approach)\b/i,
  },
  {
    title: "Coding",
    share: [0.3, 0.75],
    words: /\b(loop\w*|variable|method|function|return|initiali\w*|increment\w*|helper|write|writing|type|line)\b/gi,
    opener: /\b(?:(?:start|begin) (?:coding|writing)|let me (?:code|write)|i'll (?:code|write) (?:it|this|that))\b/i,
    activity: { code: 1.5 },
  },
  {
    title: "Testing",
    share: [0.7, 0.92],
    words: /\b(test\w*|run|runs|pass\w*|fail\w*|debug\w*|trace|walk through|edge cases?|empty|expected|bug|fix\w*|why)\b/gi,
    opener: /\b(?:let me (?:test|run|trace|check)|walk through (?:it|the code|an example)|i think that's it|i'm done)\b/i,
    activity: { tests: 2, code: 0.5 },
  },
  {
    title: "Follow-up and wrap-up",
    startsWith: FOLLOW_UP,
    share: [0.88, 1],
    words: /\b(what if|now (?:say|imagine|suppose)|instead|more time|sum(?:marise|marize| up)|we're at time|minutes left|follow.up)\b/gi,
    opener: /\b(?:to sum up|sum up your solution|we're at time|with more time)\b/i,
  },
];

const LOW_LEVEL_PHASES: PhaseGuide[] = [
  {
    title: "Scope",
    share: [0, 0.11],
    words: /\b(can (?:it|there|the|we|i)|do (?:we|i) need|should (?:it|we|i)|what if|assum\w*|clarif\w*|scope|leave out|brief|requirements?|rules?|allowed)\b/gi,
    opener: /\b(?:in my own words|let me make sure|just to clarify|out of scope|the brief (?:says|is))\b/i,
  },
  {
    title: "Class design",
    share: [0.11, 0.27],
    words: /\b(class(?:es)?|in charge of|responsib\w*|owns?|knows?|holds?|interface|enum|outline|belongs?|entit\w*|object|separate)\b/gi,
    opener: /\b(?:(?:the|my) (?:main )?classes|i'd have (?:a|one|two|three|four|five)|in charge of|walk (?:me|you) through (?:your|my) (?:design|classes))\b/i,
    activity: { code: 0.3 },
  },
  {
    title: "Building the core",
    share: [0.27, 0.62],
    words: /\b(method|function|return|constructor|loop\w*|map|list|field|write|writing|type|run|runs|test\w*|pass\w*|fail\w*|fix\w*|compile\w*)\b/gi,
    opener: /\b(?:(?:start|begin) (?:coding|writing|building)|let me (?:code|write|build|run)|i'll (?:code|write|build|start))\b/i,
    activity: { code: 1, tests: 1 },
  },
  {
    title: "The change",
    startsWith: CHANGE,
    share: [0.62, 0.89],
    words: /\b(change\w*|touch\w*|new (?:rule|price|prices|requirement)|affect\w*|only place|stays? the same|swap\w*)\b/gi,
    opener: /\b(?:this (?:touches|affects|only changes)|what changes is)\b/i,
    activity: { code: 0.5, tests: 0.5 },
  },
  {
    title: "Wrap-up",
    share: [0.89, 1],
    words: /\b(same (?:moment|time)|at once|lock\w*|synchroni\w*|thread\w*|next|another day|more time|sum(?:marise|marize| up)|we're at time|minutes left)\b/gi,
    opener: /\b(?:to sum up|sum up your design|we're at time|about five minutes left|with more time|with another day)\b/i,
  },
];

/** Marks how well a line fits a phase: its words, plus a small pull towards when that phase usually happens. */
function fit(line: Draft, guide: PhaseGuide, totalMs: number): number {
  const { share, words: cue, opener, activity } = guide;
  const at = totalMs > 0 ? line.atMs! / totalMs : 0;
  const off = Math.max(share[0] - at, at - share[1], 0);
  const isTalk = line.source === "candidate" || line.source === "interviewer";
  const cues = isTalk ? Math.min(3, (line.text.match(cue) ?? []).length) + (opener.test(line.text) ? 3 : 0) : activity?.[line.source] ?? 0;
  return cues - off * 1.5 + (guide.startsWith === line.who ? 1000 : 0);
}

/**
 * Splits the lines into the usual phases, in order, by finding the boundaries that fit
 * the words and the clock best. A phase that never happened is left out.
 */
function splitPhases(lines: Line[], session: RecordingSession): Phase[] {
  if (lines.length === 0) return [];
  // A leadership round is one long talk; the questions in it show where a story starts.
  if (session.interview?.leadership) return [{ title: "The round", startMs: 0, endMs: session.durationMs, lines }];
  const PHASES = isLowLevelDesign(session.coding)
    ? LOW_LEVEL_PHASES.filter((p) => p.startsWith !== CHANGE || session.interview?.curveball)
    : session.coding ? CODING_PHASES : isAgentQuestion(session.question) ? AGENT_PHASES : DESIGN_PHASES;
  // An interview stopped early is measured against its planned length: ten minutes in is still requirements.
  const totalMs = Math.max(session.durationMs, (session.interview?.baseMinutes ?? 0) * 60_000 * 0.8);
  // best[p] = best total so far with the current line in phase p; came[i][p] = the phase of line i - 1.
  let best = PHASES.map((_, p) => fit(lines[0], PHASES[p], totalMs) - (p === 0 ? 0 : 1));
  const came: number[][] = [PHASES.map((_, p) => p)];
  for (let i = 1; i < lines.length; i++) {
    const from = PHASES.map((_, p) => {
      let q = p;
      for (let c = 0; c < p; c++) if (best[c] - 1 > best[q] - (q === p ? 0 : 1)) q = c;
      return q;
    });
    best = PHASES.map((_, p) => best[from[p]] - (from[p] === p ? 0 : 1) + fit(lines[i], PHASES[p], totalMs));
    came.push(from);
  }
  const phaseOf = new Array<number>(lines.length);
  phaseOf[lines.length - 1] = best.indexOf(Math.max(...best));
  for (let i = lines.length - 1; i > 0; i--) phaseOf[i - 1] = came[i][phaseOf[i]];

  const phases: Phase[] = [];
  lines.forEach((line, i) => {
    if (i === 0 || phaseOf[i] !== phaseOf[i - 1]) {
      if (phases.length) phases[phases.length - 1].endMs = line.atMs!;
      phases.push({ title: PHASES[phaseOf[i]].title, startMs: i === 0 ? 0 : line.atMs!, endMs: session.durationMs, lines: [] });
    }
    phases[phases.length - 1].lines.push(line);
  });
  return phases;
}

/** Everything the judge gets to see from one recording. Nothing said is cut, however long the interview. */
export function readInterview(session: RecordingSession): Interview {
  const graph = buildSceneGraph(session.finalScene.elements, { question: session.question });
  const talk = talkLines(session);
  const drafts = [...talk.lines, ...(session.coding ? codeLines(session) : drawingLines(session, graph))].sort((a, b) => a.atMs! - b.atMs!);
  let n = 0;
  const number = (d: Draft): Line => ({ ref: `L${++n}`, ...d });
  const before = talk.before.map(number);
  const lines = drafts.map(number);

  if (session.coding) {
    const code = finalCodeLines(session).map((line, i): Line => ({ ref: `C${i + 1}`, ...line }));
    return { before, phases: splitPhases(lines, session), diagram: code.length ? [{ title: "Final code", lines: code }] : [], strokes: 0 };
  }

  const times = drawnAt(session);
  let d = 0;
  const diagram = describeSceneGraph(graph).map((s) => ({
    title: s.title,
    lines: s.items.map((item): Line => ({ ref: `D${++d}`, atMs: times.get(item.id), source: "canvas", who: "Canvas", text: item.text })),
  }));
  return { before, phases: splitPhases(lines, session), diagram, strokes: graph.strokes };
}

/** Every line, for looking citations up. */
export function allLines(interview: Interview): Line[] {
  return [...interview.before, ...interview.phases.flatMap((p) => p.lines), ...interview.diagram.flatMap((s) => s.lines)];
}
