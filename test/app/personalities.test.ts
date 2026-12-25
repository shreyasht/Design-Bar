// Hobbs's personalities: they change how he sounds, never what he gives away or how you're scored.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "./setup";
import { personalityLabels, whoYouGet, type Personality } from "../../src/entities/personality";
import type { JudgeReport } from "../../src/entities/recording";
import { checkInLine, designOpening, leadershipOpening, lowLevelOpening, openingLine, takeYourTimeLine } from "../../src/features/chatbot";
import { mannerOf, mannerSection } from "../../src/features/chatbot/api/personalities";
import { isCheckIn } from "../../src/features/chatbot/lib/turnTaking";
import { askChatbot, type Round } from "../../src/features/chatbot/lib/runChatbot";
import { createCodingSession, PROBLEMS } from "../../src/features/coding";
import { buildJudgePrompt } from "../../src/features/judge/api/buildJudgePrompt";
import { runJudge } from "../../src/features/judge/lib/runJudge";
import { buildScorecard } from "../../src/features/judge/lib/scorecard";
import { readInterview } from "../../src/features/judge/lib/timeline";
import { JudgeReportDialog } from "../../src/features/judge/ui/JudgeReport";
import { createLeadershipRound, planRound } from "../../src/features/leadership/lib/rounds";
import { installBrowserStorage } from "../../src/shared/lib/storage/browserStorage";
import { LEADERSHIP_SAMPLES, SAMPLES } from "../judge/samples";
import { standInReplies } from "../judge/stand-ins";
import { openRoom } from "./hands-free-rig";

vi.mock("../../src/shared/components/ui/dialog", () => {
  const box = ({ children }: { children?: unknown }) => createElement("div", null, children as never);
  return { Dialog: box, DialogContent: box, DialogDescription: box, DialogFooter: box, DialogHeader: box, DialogTitle: box };
});

const ALL = Object.keys(personalityLabels) as Personality[];
const questions = planRound("conflict", "em");
const ROUNDS: [string, Round | undefined][] = [
  ["system design", undefined],
  ["coding", { kind: "coding" }],
  ["low-level design", { kind: "low-level-design", partner: true }],
  ["leadership", { kind: "leadership", questions }],
];

beforeAll(() => installBrowserStorage());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("who you get", () => {
  it("is who you picked, any of them for a surprise, and the usual Hobbs in older interviews", () => {
    for (const p of ALL) expect(whoYouGet(p)).toBe(p);
    expect(new Set([0, 0.3, 0.6, 0.999].map((r) => whoYouGet("surprise", r)))).toEqual(new Set(ALL));
    expect(whoYouGet(undefined)).toBeUndefined();
  });

  it("is kept with the interview as you picked it, so a surprise stays one", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
    const kinds = [
      () => createCodingSession(PROBLEMS[0], "em", "surprise"),
      () => createLeadershipRound("conflict", "em", "surprise"),
      () => window.canvasAPI.create("URL Shortener", undefined, "em", "surprise"),
    ];
    for (const create of kinds) {
      await create();
      const { canvases, lastActiveId } = await window.canvasAPI.list();
      expect(canvases.find((c) => c.id === lastActiveId)).toMatchObject({ level: "em", personality: "surprise" });
    }
    expect(await window.canvasAPI.create("Older")).not.toHaveProperty("personality");
  });
});

describe("Hobbs in a mood", () => {
  async function instructions(round: Round | undefined, personality?: Personality, minutes = 3): Promise<string> {
    let sent = "";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      sent = JSON.parse(String(init?.body)).messages[0].content;
      return new Response(JSON.stringify({ content: "Okay." }));
    });
    const timing = { elapsedMs: minutes * 60_000, limitMs: 45 * 60_000, extensions: 0, maxExtensions: 2 };
    await askChatbot("local", "fast", "Design a shop.", [], "Hi.", timing, "em", "Hobbs", undefined, undefined, round, undefined, personality);
    return sent;
  }

  it.each(ROUNDS)("keeps every rule of a %s interview, and adds his manner after them", async (_name, round) => {
    const usual = await instructions(round);
    expect(usual).not.toContain("Your manner in this interview");
    for (const p of ALL) {
      const sent = await instructions(round, p);
      expect(sent).toBe(usual + mannerSection(p));
      expect(sent).toContain("Every rule above still holds");
      // The same all through the interview, so the AI can reuse what it has read.
      expect(await instructions(round, p, 30)).toBe(sent);
    }
  });

  it("gives each of them a greeting and lines of their own, in every round", () => {
    for (const p of ALL) {
      const hello = mannerOf(p).greeting("Ada");
      expect(hello).toContain("Ada");
      expect(designOpening("Ada", "Shop", "Design a shop.", p)).toBe(`${hello} Here's the problem. Design a shop. Ask me anything you want to settle first, then take me through your design.`);
      for (const line of [openingLine("Ada", "Shop", p), lowLevelOpening("Ada", "Shop", p), leadershipOpening("Ada", questions, p)]) expect(line.startsWith(`${hello} `)).toBe(true);
    }
    expect(new Set(ALL.map((p) => mannerSection(p))).size).toBe(ALL.length);
    expect(new Set(ALL.map((p) => mannerOf(p).greeting("Ada"))).size).toBe(ALL.length);
    expect(takeYourTimeLine("quiet", 0)).toBe("Okay.");
    expect(checkInLine("rushed", 0)).toMatch(/keep moving/);
  });

  it("leaves the box he asked about outlined when he checks in, whatever his mood", () => {
    for (const p of [undefined, ...ALL]) for (const line of mannerOf(p).checkIn) expect(isCheckIn(line)).toBe(true);
  });

  it("sounds like it when you ask for time to think on a call", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const room = await openRoom({}, { personality: "rushed" });
    await room.speak("Let me think for a second.");
    await room.pass(3000);
    expect(room.messages).toEqual(["you: Let me think for a second.", "hobbs: Okay, but keep an eye on the time."]);
    await room.close();
  });
});

describe("the judge", () => {
  const samples = [SAMPLES[0], LEADERSHIP_SAMPLES[0]];

  it("reads exactly the same whoever you got", () => {
    for (const { session, level } of samples) {
      const read = (personality?: Personality) => {
        const s = { ...session, interview: { ...session.interview!, personality } };
        return JSON.stringify(buildJudgePrompt(s, readInterview(s), [], level));
      };
      for (const p of ALL) expect(read(p)).toBe(read());
      expect(read()).toContain("Score only what the candidate did");
    }
  });

  it("leaves it to the app to put the interviewer on the scorecard", async () => {
    const sample = SAMPLES[0];
    const replies = standInReplies(sample.id);
    let call = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: replies[call++] })));
    const session = { ...sample.session, interview: { ...sample.session.interview!, personality: "skeptical" as const } };
    const report = await runJudge("local", "smart", session, () => undefined, sample.level);
    expect(report.personality).toBe("skeptical");
    expect(buildScorecard(session, report, "Shop")).toContain("- **Interviewer:** Skeptical\n");

    const show = (r: JudgeReport) => renderToStaticMarkup(createElement(JudgeReportDialog, { report: r, canvasName: "Shop", durationMs: 60_000, onClose: () => undefined }));
    expect(show(report)).toContain("Skeptical interviewer");
    const older = { ...report, personality: undefined };
    expect(show(older)).not.toMatch(/interviewer<\/p>|You got the/);
    expect(buildScorecard(session, older, "Shop")).not.toContain("**Interviewer:**");
  });
});
