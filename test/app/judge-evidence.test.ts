import { describe, expect, it } from "vitest";
import "./setup";
import { EvidenceChecker } from "../../src/features/judge/lib/evidence";
import { readInterview } from "../../src/features/judge/lib/timeline";
import { InterviewBuilder } from "../judge/builder";

const interview = readInterview(
  new InterviewBuilder({ id: "t", title: "T", question: "Design a parking garage.", minutes: 45 })
    .say("1:00", "Before drawing, who uses this garage?")
    .asks("2:00", "Have you thought about rate limiting the gate?")
    .say("4:00", "I would not cache the free spots, because a stale count sends drivers to a full level.")
    .box("5:00", "gate", "Entry Gate", 0, 0)
    .box("5:10", "db", "Spots DB", 400, 0)
    .arrow("5:20", "gate", "db", "claim")
    .build(),
);
const checker = new EvidenceChecker(interview);
const check = (claim: object) => checker.check({ note: "n", ...claim });

describe("checking the judge's quotes", () => {
  it("accepts a real quote and says when it was", () => {
    expect(check({ line: "L3", quote: "a stale count sends drivers to a full level" })).toEqual({
      note: "n",
      quote: "a stale count sends drivers to a full level",
      source: "candidate",
      atMs: 240_000,
    });
  });

  it("corrects a wrong or missing line number", () => {
    expect(check({ line: "L1", quote: "a stale count sends drivers to a full level" })?.atMs).toBe(240_000);
    expect(check({ quote: "who uses this garage" })?.atMs).toBe(60_000);
  });

  it("forgives case, punctuation and a quote with a gap", () => {
    expect(check({ quote: "BEFORE drawing — who uses this garage" })?.quote).toBe("Before drawing, who uses this garage?");
    expect(check({ quote: "I would not cache ... sends drivers to a full level" })?.quote).toBe(
      "I would not cache … sends drivers to a full level",
    );
  });

  it("shows just the quote, not a longer stretch that also holds its words", () => {
    const talk = new InterviewBuilder({ id: "t", title: "T", question: "", minutes: 45 })
      .say("1:00", "Then the gates get everything. I guess the gates could have a small local count as a backup.")
      .build();
    const found = new EvidenceChecker(readInterview(talk)).check({ note: "n", quote: "I guess the gates could have a small local count as a backup" });
    expect(found?.quote).toBe("I guess the gates could have a small local count as a backup");
  });

  it("shows what was really said when the judge's copy is off, like a lost 'not'", () => {
    expect(check({ quote: "I would cache the free spots, because a stale count" })?.quote).toContain("would not cache");
  });

  it("throws out words nobody said", () => {
    expect(check({ line: "L3", quote: "I would shard the spots table by garage" })).toBeUndefined();
    expect(check({ line: "L3", quote: "stale spots drivers count level because" })).toBeUndefined();
    expect(check({ line: "L3", quote: "the" })).toBeUndefined();
    expect(check({ line: "L3" })).toBeUndefined();
    expect(checker.check({ quote: "who uses this garage" })).toBeUndefined();
  });

  it("can quote the diagram", () => {
    expect(check({ quote: "Entry Gate -> Spots DB: claim" })).toMatchObject({ source: "canvas", quote: "Entry Gate -> Spots DB: claim" });
    // Both boxes are there, but no arrow goes that way.
    expect(check({ quote: "Spots DB -> Entry Gate" })).toBeUndefined();
  });
});

describe("checking what the judge says was missing", () => {
  it("accepts it when the topic never came up", () => {
    expect(check({ missing: ["payment", "refund"] })).toEqual({ note: "n" });
  });

  it("throws it out when the candidate said or drew it", () => {
    expect(check({ missing: ["payment", "stale"] })).toBeUndefined();
    expect(check({ missing: ["spots db"] })).toBeUndefined();
    expect(check({ missing: [] })).toBeUndefined();
  });

  it("doesn't count what only the interviewer brought up", () => {
    expect(check({ missing: ["rate limit"] })).toEqual({ note: "n" });
  });
});
