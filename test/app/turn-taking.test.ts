import { describe, expect, it } from "vitest";
import {
  asksForThinkingTime,
  checkInLine,
  endsWithFiller,
  joinAnswer,
  shouldReask,
  takeYourTimeLine,
} from "../../src/features/chatbot/lib/turnTaking";

describe("endsWithFiller", () => {
  it.each(["I'd shard by user id, um", "We put a cache in front and", "So the writes go to Kafka, so...", "uh", "and then", "I mean"])(
    "keeps listening after %s",
    (t) => expect(endsWithFiller(t)).toBe(true),
  );
  it.each(["I'd shard by user id.", "That's my answer", "Use a CDN for the images", "Sounds good, thanks"])(
    "treats %s as finished",
    (t) => expect(endsWithFiller(t)).toBe(false),
  );
});

describe("joinAnswer", () => {
  it("joins a held piece and the next one", () => {
    expect(joinAnswer("We put a cache in front and", " then shard the database.")).toBe(
      "We put a cache in front and then shard the database.",
    );
    expect(joinAnswer("", "Hello")).toBe("Hello");
  });
});

describe("shouldReask", () => {
  const base = { lastAssistantText: "How would you handle hot keys?", quietMs: 21_000, idleSeconds: 20, alreadyReasked: false };
  it("re-asks once after a question and a long silence", () => {
    expect(shouldReask(base)).toBe(true);
    expect(shouldReask({ ...base, alreadyReasked: true })).toBe(false);
  });
  it("waits until the silence is long enough", () => {
    expect(shouldReask({ ...base, quietMs: 19_000 })).toBe(false);
  });
  it("doesn't re-ask a statement, or when turned off, or after your message", () => {
    expect(shouldReask({ ...base, lastAssistantText: "Good, that covers it." })).toBe(false);
    expect(shouldReask({ ...base, idleSeconds: 0 })).toBe(false);
    expect(shouldReask({ ...base, lastAssistantText: undefined })).toBe(false);
  });
  it("handles a question ending in a quote or bracket", () => {
    expect(shouldReask({ ...base, lastAssistantText: 'What does "fast" mean here?"' })).toBe(true);
  });
});

describe("asksForThinkingTime", () => {
  it.each(["Let me think.", "Hmm, give me a minute", "Hold on", "One second please", "Um, just a moment", "OK so I'd use Kafka here, let me think about partitions", "I need some time"])(
    "hears a request for time in %s",
    (t) => expect(asksForThinkingTime(t)).toBe(true),
  );
  it.each([
    "I'd keep a one second timeout on the cache and retry with backoff, then fall back to the database and log it for review later",
    "The design is ready",
    "Let's hold the lock",
    "I'd retry after one second",
    "The cache entry lives for a minute",
  ])("doesn't mistake %s for it", (t) => expect(asksForThinkingTime(t)).toBe(false));
});

describe("lines", () => {
  it("gives a short take-your-time line and a gentle check-in question", () => {
    expect(takeYourTimeLine(0)).toMatch(/take your time/i);
    expect(checkInLine(0.99)).toMatch(/\?$/);
  });
});
