// Everything around a leadership round that doesn't need the screen: the themes, how a round is
// put together, what Hobbs may say, what the judge sees, and what ends up in the story bank.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCalls } from "./setup";
import { STRONG_STORY, THEMES, THEME_GROUPS, themeOf, type LeadershipQuestion } from "../../src/entities/leadership";
import { targetLevelLabels, type TargetLevel } from "../../src/entities/settings/model/types";
import { buildLeadershipSystemPrompt, leadershipNow, leadershipOpening } from "../../src/features/chatbot/api/buildLeadershipPrompt";
import { askChatbot } from "../../src/features/chatbot/lib/runChatbot";
import { strongRoundPoints } from "../../src/features/judge/api/buildLeadershipJudgePrompt";
import { buildJudgePrompt } from "../../src/features/judge/api/buildJudgePrompt";
import { runJudge } from "../../src/features/judge/lib/runJudge";
import { buildScorecard } from "../../src/features/judge/lib/scorecard";
import { readInterview } from "../../src/features/judge/lib/timeline";
import { barFor, rubricFor } from "../../src/features/judge/model/rubric";
import { createLeadershipRound, planRound, roundMinutes } from "../../src/features/leadership/lib/rounds";
import { deleteStory, keepToldStories, loadStories, readiness, saveStory, storiesFor, type BankStory } from "../../src/features/leadership/lib/storyBank";
import { installBrowserStorage } from "../../src/shared/lib/storage/browserStorage";
import { loadChatDraft } from "../../src/shared/lib/storage/sessionDrafts";
import type { ExcalidrawFile } from "../../src/entities/canvas";
import { LEADERSHIP_SAMPLES } from "../judge/samples";
import { standInReplies } from "../judge/stand-ins";

const LEVELS: TargetLevel[] = ["staff", "senior-staff", "em", "senior-em", "director"];
const [strong, weak] = LEADERSHIP_SAMPLES;

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const judge = (sample: (typeof LEADERSHIP_SAMPLES)[number]) => {
  const replies = standInReplies(sample.id);
  let call = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: replies[call++] })));
  return runJudge("local", "smart", sample.session, () => undefined, sample.level).then((report) => ({ report, calls: call }));
};

describe("the themes", () => {
  it("are twelve, four of them to prepare first, each with questions of its own for every role", () => {
    expect(THEMES).toHaveLength(12);
    expect(THEMES.filter((t) => t.first)).toHaveLength(4);
    const questions = THEMES.flatMap((t) => Object.values(t.questions).flat());
    expect(new Set(questions).size).toBe(THEMES.length * 3 * 2);
    for (const theme of THEMES) expect(theme.strong).toHaveLength(3);
  });

  it("don't ask someone without direct reports about managing people", () => {
    for (const theme of THEMES) for (const q of theme.questions.lead) expect(q).not.toMatch(/you managed|reporting to you|let someone go|your engineers|your managers/i);
  });
});

describe("a round", () => {
  it("on one theme has one question, for the level's role", () => {
    for (const [level, role] of [["staff", "lead"], ["em", "manager"], ["director", "director"]] as const) {
      const [only, ...rest] = planRound("hiring", level);
      expect(rest).toEqual([]);
      expect(themeOf("hiring").questions[role]).toContain(only.question);
    }
  });

  it("that's a surprise covers four themes, with at least one from each group", () => {
    for (let i = 0; i < 50; i++) {
      const themes = planRound(undefined, "em").map((q) => themeOf(q.theme));
      expect(new Set(themes).size).toBe(4);
      expect(new Set(themes.map((t) => t.group)).size).toBe(THEME_GROUPS.length);
    }
  });

  it("doesn't open with the question you had last time", async () => {
    installBrowserStorage();
    const seen: string[] = [];
    for (let i = 0; i < 2; i++) {
      await createLeadershipRound("conflict", "em");
      const { lastActiveId, canvases } = await window.canvasAPI.list();
      expect(canvases.find((c) => c.id === lastActiveId)).toMatchObject({ name: "Conflict", kind: "leadership", level: "em" });
      const file = (await window.canvasAPI.load(lastActiveId!)) as ExcalidrawFile;
      expect(file.leadership?.notes).toEqual([]);
      const { question } = file.leadership!.questions[0];
      expect((await loadChatDraft(lastActiveId!))?.interviewQuestionFull).toBe(question);
      seen.push(question);
    }
    expect(new Set(seen).size).toBe(2);
  });

  it("is 20 minutes on one theme, and as long as usual on several", () => {
    expect(roundMinutes(planRound("conflict", "em"), 45)).toBe(20);
    expect(roundMinutes(planRound("conflict", "em"), 15)).toBe(15);
    expect(roundMinutes(planRound(undefined, "em"), 45)).toBe(45);
  });
});

describe("Hobbs in a leadership round", () => {
  const surprise = planRound(undefined, "em");
  const prompt = (level: TargetLevel, questions = surprise) => buildLeadershipSystemPrompt(questions, level);

  it("gets the questions, and never what a strong answer has", () => {
    for (const { question } of surprise) expect(prompt("em")).toContain(question);
    for (const point of strongRoundPoints(surprise)) expect(prompt("em")).not.toContain(point.replace(/^[^:]+: /, ""));
  });

  it("presses on something different at each level, by the same rules", () => {
    expect(new Set(LEVELS.map((l) => prompt(l))).size).toBe(LEVELS.length);
    for (const level of LEVELS) expect(prompt(level)).toContain(`a candidate for a ${targetLevelLabels[level]} role`);
    const rules = LEVELS.map((l) => prompt(l).slice(prompt(l).indexOf("How the round goes:")));
    expect(new Set(rules).size).toBe(1);
    for (const level of ["staff", "senior-staff"] as const) expect(prompt(level)).toContain("never expect them to have hired, promoted, rated or let go");
  });

  it("opens with the first question only", () => {
    const opening = leadershipOpening("Hobbs", surprise);
    expect(opening).toContain(surprise[0].question);
    for (const { question } of surprise.slice(1)) expect(opening).not.toContain(question);
  });

  it("knows from the clock which question he should be on", () => {
    const at = (minutes: number, questions: LeadershipQuestion[], limit = 45) =>
      leadershipNow(questions, { elapsedMs: minutes * 60_000, limitMs: limit * 60_000, extensions: 0, maxExtensions: 2 });
    expect(at(1, surprise)).toContain("question 1 around now");
    expect(at(24, surprise)).toContain("question 3 around now");
    expect(at(50, surprise)).toContain("question 4 around now");
    expect(at(8, surprise.slice(0, 1), 20)).toContain("Stay with the theme");
  });

  it("is sent these instructions, with only the clock changing from turn to turn", async () => {
    const sent: { role: string; content: string }[][] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)).messages);
      return new Response(JSON.stringify({ content: "Okay. What did you say?" }));
    });
    for (const minutes of [3, 9]) {
      const timing = { elapsedMs: minutes * 60_000, limitMs: 45 * 60_000, extensions: 0, maxExtensions: 2 };
      await askChatbot("local", "fast", "", [], "We fixed it.", timing, "em", "Hobbs", undefined, undefined, { kind: "leadership", questions: surprise });
    }
    expect(sent[0][0].content).toBe(prompt("em"));
    expect(sent[1][0]).toEqual(sent[0][0]);
    expect(sent[1][2].content).not.toBe(sent[0][2].content);
  });
});

describe("judging a round", () => {
  it("shows the judge everything said, the questions, and the bar for the level", () => {
    const [system, user] = buildJudgePrompt(strong.session, readInterview(strong.session), strongRoundPoints(strong.session.interview!.leadership!), "em");
    for (const said of ["Then I stopped talking", "this is on me", "What did you miss?"]) expect(user.content).toContain(said);
    for (const { question } of strong.session.interview!.leadership!) expect(user.content).toContain(question);
    expect(user.content).toContain(STRONG_STORY[0]);
    for (const area of rubricFor("em", strong.session)) expect(system.content).toContain(barFor(area, "em"));
    expect(system.content).toMatch(/Never make anything up for them/);
    expect(system.content).not.toMatch(/diagram|canvas/i);
  });

  it("has a bar for every area at every level it's offered for", () => {
    for (const level of LEVELS) for (const area of rubricFor(level, strong.session)) expect(barFor(area, level), `${area.name} at ${level}`).toBeTruthy();
  });

  it("takes three calls, because what a strong answer has is written down", async () => {
    const { report, calls } = await judge(strong);
    expect(calls).toBe(3);
    expect(report.strongAnswer![0].point).toBe(STRONG_STORY[0]);
    expect(report.strongAnswer).toHaveLength(8);
  });

  it("keeps the stories in the candidate's own words, and leaves out a part that was made up", async () => {
    const { report } = await judge(strong);
    const [first, second] = report.stories!;
    expect(first).toMatchObject({ themes: ["low-performer", "growing-people"], strength: 4 });
    expect(first.did!.quote).toBe("We agreed on two things in writing: one small payment change finished every week for six weeks");
    expect(first.did!.atMs).toBe(270_000);
    expect(second.themes).toEqual(["saying-no"]);
    expect(second.result).toBeUndefined();
    expect(JSON.stringify(report)).not.toContain("doubled the revenue");
  });

  it("never takes the interviewer's words for the candidate's", async () => {
    const replies = standInReplies(weak.id).map((r) => r.replace("backend and frontend had different opinions on the API", "Tell me about two people in your team who couldn't work together"));
    let call = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ content: replies[call++] })));
    const report = await runJudge("local", "smart", weak.session, () => undefined, "em");
    expect(report.stories![0].situation).toBeUndefined();
    expect(report.stories![0].result).toBeDefined();
  });

  it("puts no story, quote or feedback into the scorecard that goes to git", async () => {
    const { report } = await judge(strong);
    const card = buildScorecard(strong.session, report, "Surprise round");
    expect(card).toContain("| Low performer, Growing people | 4/5 |");
    expect(card).toContain("| Your Part | 4/5 |");
    const told = [...strong.session.events.map((e) => e.summary), ...report.stories!.map((s) => s.title), ...report.toImprove!.flatMap((i) => [i.title, i.note, i.how]), report.levelVerdict!];
    for (const text of told) expect(card).not.toContain(text);
  });
});

describe("the story bank", () => {
  const written: BankStory = { id: "mine", title: "The late migration", themes: ["delivery"], situation: "", did: "", result: "", date: "2026-01-02T00:00:00.000Z" };

  it("says which themes have a story that holds up", async () => {
    const good = (await judge(strong)).report.stories!;
    const poor = (await judge(weak)).report.stories!;
    vi.restoreAllMocks();
    await keepToldStories(good, "s1", "2026-01-05T10:00:00.000Z");
    await keepToldStories(poor, "s2", "2026-01-06T10:00:00.000Z");
    const all = await saveStory(written);
    expect(readiness(all, "low-performer")).toBe("ready");
    expect(readiness(all, "conflict")).toBe("weak");
    // Scored 4, but the ending wasn't in the recording.
    expect(readiness(all, "saying-no")).toBe("weak");
    expect(readiness(all, "delivery")).toBe("untold");
    expect(readiness(all, "hiring")).toBe("none");
    expect(storiesFor(all, "growing-people").map((s) => s.title)).toEqual(["The engineer who stopped finishing things"]);
  });

  it("replaces a round's stories when it's judged again, but not one you've edited", async () => {
    const told = (await judge(strong)).report.stories!;
    vi.restoreAllMocks();
    const [first] = await keepToldStories(told, "s1", "2026-01-05T10:00:00.000Z");
    await saveStory({ ...first, did: "In my own better words.", edited: true });
    const again = await keepToldStories(told.map((s) => ({ ...s, strength: 5 })), "s1", "2026-01-05T10:00:00.000Z");
    expect(again.map((s) => [s.did === "In my own better words.", s.strength])).toEqual([[true, 4], [false, 5]]);
    expect(await deleteStory(first.id)).toHaveLength(1);
  });

  it("is mirrored to the backup folder and comes back from there in a fresh browser", async () => {
    vi.useFakeTimers();
    fetchCalls.length = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      fetchCalls.push({ url: String(url), init });
      return new Response(JSON.stringify([written]), { status: init?.method === "PUT" || !kept.size ? 200 : 404 });
    });
    expect(await loadStories()).toEqual([written]);
    await saveStory({ ...written, id: "second" });
    await vi.advanceTimersByTimeAsync(2000);
    vi.useRealTimers();
    // An earlier test's list of interviews may be written at the same time.
    const put = fetchCalls.find((c) => c.init?.method === "PUT" && c.url.includes("stories.json"))!;
    expect(JSON.parse(String(put.init!.body))).toHaveLength(2);
    // Only ever to this computer's own server.
    for (const { url } of fetchCalls) expect(url).toMatch(/^\/api\/backup\//);
  });
});
