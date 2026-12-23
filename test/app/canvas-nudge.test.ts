import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { CanvasWatcher, NUDGE_RULES, askForNudge, givesAway, parseNudge } from "../../src/features/chatbot/lib/canvasNudge";
import { buildChatbotSystemPrompt, designNow } from "../../src/features/chatbot/api/buildChatbotPrompt";
import type { ChatbotMessage } from "../../src/entities/chatbot";

afterEach(() => vi.restoreAllMocks());

const MIN = 60_000;
const LIMIT = 45 * MIN;

/** Runs the clock a second at a time and returns the minutes at which he took a look. */
function looks(canvasAt: (elapsedMs: number) => string, options: { nudgeOnLook?: boolean; untilMs?: number } = {}) {
  const watcher = new CanvasWatcher();
  const at: number[] = [];
  for (let t = 0; t <= (options.untilMs ?? LIMIT); t += 1000) {
    if (watcher.due(t, LIMIT, () => canvasAt(t))) {
      at.push(t / MIN);
      if (options.nudgeOnLook) watcher.nudged(t);
    }
  }
  return at;
}

describe("when Hobbs looks at the canvas", () => {
  it("doesn't look at an empty or unchanged canvas", () => {
    expect(looks(() => "")).toEqual([]);
    expect(looks(() => "- App (rectangle)")).toHaveLength(1);
  });

  it("leaves the first and last minutes alone, and spaces his looks", () => {
    // Something new every 30 seconds for the whole interview.
    const at = looks((t) => `- Box ${Math.floor(t / 30_000)}`);
    expect(at[0]).toBeGreaterThanOrEqual(4);
    expect(at[at.length - 1]).toBeLessThan(40);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(3);
    // This is the most he can ever cost: one short prompt per look.
    expect(at.length).toBeLessThanOrEqual(12);
  });

  it("waits until you stop drawing", () => {
    // Changes every 10 seconds until minute 8, then stops.
    const at = looks((t) => `- Box ${Math.floor(Math.min(t, 8 * MIN) / 10_000)}`);
    expect(at).toHaveLength(1);
    expect(at[0]).toBeGreaterThanOrEqual(8.25);
  });

  it("nudges at most every six minutes and four times in all", () => {
    const at = looks((t) => `- Box ${Math.floor(t / 30_000)}`, { nudgeOnLook: true, untilMs: LIMIT });
    expect(at.length).toBeLessThanOrEqual(NUDGE_RULES.maxNudges);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(6);
  });
});

describe("what counts as a nudge", () => {
  const known = "Design a ticket shop. I'd put a cache in front of the database. App -> Database";

  it("stays quiet unless told to nudge", () => {
    expect(parseNudge("QUIET", known)).toBeUndefined();
    expect(parseNudge("Looks fine so far!", known)).toBeUndefined();
    expect(parseNudge('NUDGE: "I see the app going straight to the database now. What changed?"', known)).toBe(
      "I see the app going straight to the database now. What changed?",
    );
  });

  it("drops one that names something you haven't mentioned", () => {
    expect(givesAway("Have you thought about a message queue here?", known)).toBe(true);
    expect(givesAway("Would read replicas help?", known)).toBe(true);
    expect(givesAway("What about load-balancing that?", known)).toBe(true);
    expect(parseNudge("NUDGE: Maybe shard the database?", known)).toBeUndefined();
    // Naming what you already said or drew is fine, in any form of the word.
    expect(givesAway("You said caching comes first, but I don't see how a read gets there. Can you show me?", known)).toBe(false);
  });

  it("drops a lecture", () => {
    expect(parseNudge(`NUDGE: ${"word ".repeat(60)}`, known)).toBeUndefined();
  });
});

describe("asking for a nudge", () => {
  it("sends the talk, the canvas and what changed since the last look", async () => {
    const bodies: { role: string; messages: { content: string }[] }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ content: "NUDGE: The orders used to go through Billing. What made you change that?" }));
    });
    const history = [{ role: "user", text: "Orders go through Billing first." }] as ChatbotMessage[];
    const text = await askForNudge("local", "fast", {
      question: "Design a shop.",
      history,
      look: { before: "Connections:\n- App -> Billing\n- Billing -> Orders", canvas: "Connections:\n- App -> Orders" },
      levelLabel: "Staff Engineer",
      interviewerName: "Hobbs",
    });
    expect(text).toBe("The orders used to go through Billing. What made you change that?");
    expect(bodies).toHaveLength(1);
    // The interviewer's (faster) model does this, not the judge's.
    expect(bodies[0].role).toBe("interviewer");
    const [, said, look] = bodies[0].messages;
    expect(said).toEqual({ role: "user", content: "Orders go through Billing first." });
    expect(look.content).toContain("added App -> Orders");
    expect(look.content).toContain("removed App -> Billing");
  });
});

describe("Hobbs's own replies", () => {
  it("see the canvas, and are told not to point out what's missing", () => {
    const now = designNow(undefined, "Connections:\n- App -> Orders");
    expect(now).toContain("- App -> Orders");
    expect(now).toContain("don't say what's missing");
    expect(designNow()).not.toContain("whiteboard");
    expect(buildChatbotSystemPrompt("Design a shop.")).not.toContain("whiteboard");
  });
});
