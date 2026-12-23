// Hobbs follows the canvas while you draw and speaks up only when something
// looks wrong or the design changes direction. He points at what he sees and
// asks about it; he never says what's missing or how to fix it.

import { isAgentQuestion } from "../../../shared/lib/agentQuestion";
import { chatCompletion, type ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import type { ChatbotMessage } from "../../../entities/chatbot";

/** Times on the interview clock, in milliseconds. */
export const NUDGE_RULES = {
  /** Leave the first few minutes alone: early drawings are always unfinished. */
  firstLookMs: 4 * 60_000,
  /** At least this long between two looks. */
  betweenLooksMs: 3 * 60_000,
  /** The canvas must have been still this long, so he doesn't react to half a drawing. */
  settledMs: 15_000,
  /** At least this long between two nudges. */
  betweenNudgesMs: 6 * 60_000,
  /** Never more than this many in one interview. */
  maxNudges: 4,
  /** Leave the last minutes to the wrap-up. */
  lastMinutesMs: 5 * 60_000,
  /** Quiet needed before he speaks up. */
  quietMs: 3_000,
  /** A nudge that finds no quiet moment within this time is dropped. */
  staleMs: 45_000,
};

export type CanvasLook = { canvas: string; before: string };

/** Decides when a look at the canvas is worth asking the AI about. */
export class CanvasWatcher {
  private lastLookMs?: number;
  private seen = "";
  private pending = "";
  private pendingSinceMs = 0;
  private lastNudgeMs?: number;
  private nudges = 0;

  /** Call about once a second. Returns what to look at when a look is due, else undefined. */
  due(elapsedMs: number, limitMs: number, readCanvas: () => string): CanvasLook | undefined {
    const r = NUDGE_RULES;
    if (elapsedMs < r.firstLookMs || limitMs - elapsedMs <= r.lastMinutesMs || this.nudges >= r.maxNudges) return undefined;
    if (this.lastLookMs !== undefined && elapsedMs - this.lastLookMs < r.betweenLooksMs) return undefined;
    if (this.lastNudgeMs !== undefined && elapsedMs - this.lastNudgeMs < r.betweenNudgesMs) return undefined;
    const canvas = readCanvas();
    // Moving or recolouring boxes doesn't change the text, so it never triggers a look.
    if (!canvas || canvas === this.seen) return undefined;
    if (canvas !== this.pending) {
      this.pending = canvas;
      this.pendingSinceMs = elapsedMs;
      return undefined;
    }
    if (elapsedMs - this.pendingSinceMs < r.settledMs) return undefined;
    const before = this.seen;
    this.seen = canvas;
    this.lastLookMs = elapsedMs;
    return { canvas, before };
  }

  nudged(elapsedMs: number): void {
    this.lastNudgeMs = elapsedMs;
    this.nudges++;
  }
}

// Things a hint would name. He may only say one the candidate, the question or
// the canvas already mentioned.
const SOLUTION_WORDS =
  /\b(?:cach\w*|redis|memcached?|cdns?|queues?|queu\w+|kafka|rabbitmq|sqs|pub ?sub|streams?|shard\w*|partition\w*|replica\w*|load balanc\w*|rate limit\w*|throttl\w*|index\w*|hash\w*|bloom filters?|idempoten\w*|circuit breakers?|retr(?:y|ies)|back ?off|dead letter\w*|websockets?|long poll\w*|webhooks?|sagas?|two phase commits?|leader election|quorum|consensus|event sourcing|cqrs|graphql|grpc|nosql|sql|dynamo\w*|cassandra|postgres\w*|mysql|mongo\w*|elastic\w*|s3|object stor\w*|blob stor\w*|zookeeper|etcd|auto ?scal\w*|failover|multi region|geohash\w*|quad ?trees?|batch\w*|ttl|dedup\w*|encrypt\w*|tokens?|lock\w*|transactions?|microservices?|api gateways?|snowflake|counters?)\b/g;

// The same for agent problems, on top of the ones above.
const AGENT_SOLUTION_WORDS = new RegExp(
  `${SOLUTION_WORDS.source}|${/\b(?:guardrails?|sandbox\w*|human in the loop|approv\w*|allow ?lists?|permissions?|least privilege|embeddings?|vector \w+|retrieval|rag|mcp|sub ?agents?|orchestrat\w*|planners?|checkpoint\w*|evals?|evaluat\w*|test sets?|golden \w+|trac(?:es?|ing)|summar\w*|compact\w*|budgets?|step limits?|max(?:imum)? steps|prompt injections?|fine tun\w*|classifiers?|audit\w*|dry runs?)\b/.source}`,
  "g",
);

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
/** "caching" and "caches" both count as "cach", so naming a cache once is enough. */
const stem = (word: string) => word.split(" ").map((w) => w.slice(0, 4)).join(" ");

/** True when a nudge names a solution nobody has mentioned yet, which would be a hint. */
export function givesAway(nudge: string, known: string, solutionWords = SOLUTION_WORDS): boolean {
  const knownWords = ` ${plain(known).split(" ").map((w) => w.slice(0, 4)).join(" ")} `;
  return (plain(nudge).match(solutionWords) ?? []).some((w) => !knownWords.includes(` ${stem(w)} `));
}

/** The AI's reply as a nudge, or undefined when he should stay quiet. */
export function parseNudge(reply: string, known: string, solutionWords = SOLUTION_WORDS): string | undefined {
  const match = reply.trim().match(/^NUDGE:\s*([\s\S]+)$/i);
  if (!match) return undefined;
  const text = match[1].replace(/\s+/g, " ").replace(/^["“]|["”]$/g, "").trim();
  // Too long means he's explaining; naming something new means he's hinting.
  if (!text || text.split(" ").length > 45 || givesAway(text, known, solutionWords)) return undefined;
  return text;
}

function changes({ canvas, before }: CanvasLook): string {
  if (!before) return "(this is your first look)";
  const now = canvas.split("\n").filter((l) => l.startsWith("- "));
  const then = before.split("\n").filter((l) => l.startsWith("- "));
  const added = now.filter((l) => !then.includes(l)).map((l) => `added ${l.slice(2)}`);
  const removed = then.filter((l) => !now.includes(l)).map((l) => `removed ${l.slice(2)}`);
  return [...added, ...removed].join("\n") || "(only small wording changes)";
}

export type NudgeInput = { question: string; history: ChatbotMessage[]; look: CanvasLook; levelLabel: string; interviewerName: string };

/** One look at the canvas. Resolves to what Hobbs would say, or undefined to stay quiet. */
export async function askForNudge(
  apiKey: string,
  model: string,
  input: NudgeInput,
): Promise<string | undefined> {
  const { question, history, look } = input;
  const conversation = history.map((m) => m.text).join("\n");
  const reply = await chatCompletion(
    apiKey,
    model,
    [
      {
        role: "system",
        content: `You are ${input.interviewerName}, a human interviewer watching a candidate for a ${input.levelLabel} role draw their system design on a whiteboard. Decide whether to speak up right now. Most of the time you shouldn't: a good interviewer lets the candidate work.

Speak up only if one of these is clearly true:
1. Something is going wrong: what they drew contradicts a requirement or number you agreed on, contradicts what they said, or a path they described can't work the way it's drawn.
2. The direction is changing: they removed or replaced a main part of the design, or started solving a different problem than the one asked, without saying why.

Stay quiet if you're unsure, if the drawing is only unfinished, if a part is simply not there yet, if they already explained it, or if you already asked about it.

If you speak up:
- Point at what you see or heard, and ask about it neutrally, like "I see the writes going straight to Billing now. Walk me through that change."
- Never give a hint. Don't say what's wrong, what's missing, what to add or how to fix it. Don't name any component, technology or technique they haven't mentioned themselves.
- One or two short spoken sentences, no more than 30 words, plain English, no markdown.

Reply with exactly QUIET, or with NUDGE: followed by what you'd say.

Interview question: ${question || "(not stated)"}`,
      },
      // The talk so far, then what changes with every look, so the AI can reuse what it read last time.
      ...history.map((m): ChatMessage => ({ role: m.role, content: m.text })),
      {
        role: "system",
        content: `What's on the canvas now:
${look.canvas}

What changed since you last looked:
${changes(look)}

QUIET or NUDGE?`,
      },
    ],
    { temperature: 0.2, maxTokens: 120 },
  );
  return parseNudge(
    reply,
    [question, conversation, look.canvas, look.before].join("\n"),
    isAgentQuestion(question) ? AGENT_SOLUTION_WORDS : SOLUTION_WORDS,
  );
}
