// The scorecard shows one line for each point, and keeps the rest behind a tap.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import "./setup";
import type { JudgeReport } from "../../src/entities/recording";
import { readRun } from "../../src/features/judge/lib/combineRuns";
import { shortLine, splitVerdict } from "../../src/features/judge/lib/shortLine";
import { readInterview } from "../../src/features/judge/lib/timeline";
import { JudgeReportDialog } from "../../src/features/judge/ui/JudgeReport";
import { SAMPLES } from "../judge/samples";

vi.mock("../../src/shared/components/ui/dialog", () => {
  const box = ({ children }: { children?: unknown }) => createElement("div", null, children as never);
  return { Dialog: box, DialogContent: box, DialogDescription: box, DialogFooter: box, DialogHeader: box, DialogTitle: box };
});

describe("the one line", () => {
  it.each([
    ["Give a rough monthly figure.", "Give a rough monthly figure."],
    ["Name the store. Then say who owns it.", "Name the store."],
    ["Aim for 99.9% uptime, e.g. Redis with a replica. Then stop.", "Aim for 99.9% uptime, e.g. Redis with a replica."],
    ["Ask “who pays?” first! Then draw.", "Ask “who pays?” first!"],
    ["Say “it fails over.” Then draw.", "Say “it fails over.”"],
    ["  no full\n stop ", "no full stop"],
    ["", ""],
  ])("takes the first sentence of %j", (text, line) => expect(shortLine(text)).toBe(line));

  it("cuts a long sentence at a word", () => {
    const line = shortLine(`Say which store is the source of truth, ${"and then the next thing, ".repeat(9)}and stop.`);
    expect(line.length).toBeLessThanOrEqual(91);
    expect(line).toMatch(/^Say which store .*[a-z]…$/);
  });
});

describe("the verdict as a headline", () => {
  it.each([
    ["Leans hire at Engineering Manager: a clear design that needed prompting.", "Leans hire at Engineering Manager", "A clear design that needed prompting."],
    ["No hire at Engineering Manager, because nothing was finished.", "No hire at Engineering Manager", "Because nothing was finished."],
    ["Meets the Engineering Manager bar: clear classes.", "Meets the Engineering Manager bar", "Clear classes."],
    ["Leans hire at Engineering Manager", "Leans hire at Engineering Manager", ""],
    ["Not yet at the bar", "Not yet at the bar", ""],
  ])("splits %j", (verdict, headline, reason) => expect(splitVerdict(verdict, "Engineering Manager")).toEqual({ headline, reason }));
});

/** What shows before anything is tapped, and everything there is. */
function read(report: Partial<JudgeReport>, question?: string) {
  const html = renderToStaticMarkup(
    createElement(JudgeReportDialog, {
      report: { sessionId: "s", model: "m", judgedAt: "", overallScore: 3, dimensions: [], strengths: [], improvements: [], ...report },
      canvasName: "URL Shortener",
      durationMs: 60_000,
      question,
      onClose: () => undefined,
    }),
  );
  let folded = 0;
  let shown = "";
  let all = "";
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part === "</summary>") folded++;
    else if (part === "</details>") folded--;
    else if (!part.startsWith("<")) {
      all += part;
      if (!folded) shown += part;
    }
  }
  return { shown, all };
}

const fix = (n: number, short?: string) => ({
  title: `Problem ${n}`,
  ...(short && { short }),
  note: `What went wrong with ${n}.`,
  quote: `words ${n}`,
  how: `Do this about ${n}. And a second sentence on ${n}.`,
  say: `Line ${n}`,
  read: [{ title: `Article ${n}`, source: "A site", url: `https://example.com/${n}` }],
});

describe("the scorecard on screen", () => {
  it("shows the top three fixes first, a line each, and keeps everything else", () => {
    const { shown, all } = read({
      toImprove: [1, 2, 3, 4, 5].map((n) => fix(n, `Short ${n}.`)),
      wentWell: [1, 2, 3, 4].map((n) => ({ title: `Good ${n}`, short: `Why ${n}.`, note: `Long why ${n}.`, quote: `said ${n}` })),
      dimensions: [{ name: "Scalability", score: 3, observations: [{ note: "Shows numbers.", quote: "40 a second" }] }],
      strongAnswer: [{ point: "Survive losing the cache.", status: "missed" }],
      levelVerdict: "Leans hire at Engineering Manager: sound, but late on cost.",
      targetLevel: "Engineering Manager",
      model: "opus",
      runScores: [3, 3, 4],
      timeExtensions: 1,
      removedClaims: 2,
    }, "Design a URL shortener.");
    expect(shown).toContain("Problem 3. Short 3.");
    expect(shown).toContain("2 more to work on");
    expect(shown).toContain("Good 3. Why 3.");
    expect(shown).toContain("1 more that went well");
    expect(shown).toContain("0 of 1 covered");
    expect(shown.indexOf("Problem 1")).toBeLessThan(shown.indexOf("Good 1"));
    expect(shown).toMatch(/^URL Shortener · 0?1:00Leans hire at Engineering ManagerSound, but late on cost\./);
    const behind = ["opus", "3, 3, 4", "Time extensions: 1/2", "2 claims were left out", "Problem 4", "Good 4", "What went wrong with 1.", "words 1", "Do this about 1. And a second sentence on 1.", "Line 1", "Article 1", "Long why 1.", "said 1", "Shows numbers.", "40 a second", "Survive losing the cache.", "Design a URL shortener."];
    for (const text of behind) {
      expect(shown).not.toContain(text);
      expect(all).toContain(text);
    }
  });

  it("makes a line for scorecards saved before the judge wrote one", () => {
    const { shown, all } = read({ toImprove: [fix(1)], wentWell: [{ title: "Good", note: "It worked. For two reasons." }] });
    expect(shown).toContain("Problem 1. Do this about 1.");
    expect(shown).not.toContain("a second sentence");
    expect(shown).toContain("Good. It worked.");
    expect(all).toContain("For two reasons.");
  });

  it("shows a leadership round's stories by name, and opens to your own words", () => {
    const { shown, all } = read({
      stories: [{ title: "Missed dates", themes: ["low-performer"], strength: 4, did: { quote: "I sat down with him", atMs: 60_000 }, fix: "Say how long it took." }],
    });
    expect(shown).toContain("Missed dates");
    for (const text of ["I sat down with him", "You didn&#x27;t say how it ended.", "Say how long it took."]) {
      expect(shown).not.toContain(text);
      expect(all).toContain(text);
    }
  });

  it("still reads the oldest scorecards, which only have plain text", () => {
    const { shown, all } = read({
      strengths: ["Clear API"],
      improvements: ["Talk about caching. You left the database to take every read."],
      dimensions: [{ name: "Scalability", score: 2, observations: ["Good sharding."] }],
    });
    expect(shown).toContain("Clear API");
    expect(shown).toContain("Talk about caching.");
    expect(shown).not.toContain("every read");
    expect(all).toContain("You left the database to take every read.");
    expect(all).toContain("Good sharding.");
  });
});

describe("the judge's short lines", () => {
  it("are kept when it gives them, and not needed when it doesn't", () => {
    const point = { title: "Cost", note: "It never came up.", how: "Name the biggest cost.", missing: ["zebra crossing"] };
    const read = readRun(
      { overallScore: 3, dimensions: [{ name: "Scalability", score: 3 }], wentWell: [{ ...point, short: "Clear." }, point], toImprove: [{ ...point, short: " Price it. " }, point] },
      readInterview(SAMPLES[0].session),
      ["Scalability"],
      [],
    );
    expect(read.toImprove.map((i) => i.short)).toEqual(["Price it.", undefined]);
    expect(read.wentWell.map((i) => i.short)).toEqual(["Clear.", undefined]);
  });
});
