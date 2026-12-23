import { describe, expect, it } from "vitest";
import "./setup";
import { buildScorecard, scorecardFileName, scorecardStatus } from "../../src/features/judge/lib/scorecard";
import { buildJudgePrompt } from "../../src/features/judge/api/buildJudgePrompt";
import { readInterview } from "../../src/features/judge/lib/timeline";
import { interviewLimitMs } from "../../src/entities/recording/model/types";
import { normalizeTargetLevel } from "../../src/entities/settings/model/types";
import { AGENT_QUESTIONS, SAMPLE_QUESTIONS, setPendingQuestion, takePendingQuestion } from "../../src/features/questions/model/sampleQuestions";
import type { JudgeReport, RecordingSession } from "../../src/entities/recording";

function session(overrides: Partial<RecordingSession> = {}): RecordingSession {
  return {
    schemaVersion: "1",
    app: "system-design-ai",
    sessionId: "abcdef123456",
    canvasId: "c1",
    canvasName: "URL Shortener",
    startedAt: "2026-03-04T10:00:00.000Z",
    endedAt: "2026-03-04T10:45:00.000Z",
    durationMs: 45 * 60_000,
    eventCount: 1,
    events: [],
    finalScene: { elements: [] },
    question: "Design a URL shortener.",
    transcription: [{ startMs: 0, endMs: 1000, text: "I would start with requirements." }],
    chatHistory: [{ role: "assistant", text: "What's the read/write ratio?", timestamp: "2026-03-04T10:05:00.000Z" } as never],
    interview: { baseMinutes: 45, extensions: 0, nudges: [] },
    ...overrides,
  } as RecordingSession;
}

const report = {
  overallScore: 3,
  summary: "Solid design.",
  dimensions: [{ name: "Scalability", score: 3, feedback: "Good sharding." }],
  strengths: ["Clear API"],
  improvements: ["Talk about caching"],
  targetLevel: "Engineering Manager",
  levelVerdict: "Hire",
} as unknown as JudgeReport;

describe("scorecard", () => {
  it("marks a full session completed and a short one not completed", () => {
    expect(scorecardStatus(session()).completed).toBe(true);
    expect(scorecardStatus(session({ durationMs: 20 * 60_000 })).reason).toBe("Not completed: stopped at 20 of 45 minutes");
    const interrupted = session({ interview: { baseMinutes: 45, extensions: 0, nudges: [], savedAfterInterruption: true } as never });
    expect(scorecardStatus(interrupted).reason).toMatch(/interruption/);
    expect(scorecardStatus(session({ interview: undefined })).completed).toBe(true);
  });

  it("names the file by date, question and session", () => {
    expect(scorecardFileName(session(), "URL Shortener!")).toBe("2026-03-04-url-shortener-abcdef12.md");
    expect(scorecardFileName(session(), "???")).toBe("2026-03-04-interview-abcdef12.md");
  });

  it("writes the score, verdict and feedback", () => {
    const md = buildScorecard(session(), report, "URL Shortener");
    expect(md).toContain("# URL Shortener");
    expect(md).toContain("**Overall score:** 3/5");
    expect(md).toContain("**Verdict:** Hire");
    expect(md).toContain("Scalability");
    const partial = buildScorecard(session({ durationMs: 10 * 60_000 }), report, "URL Shortener");
    expect(partial).toContain("**Score so far:** 3/5");
  });
});

describe("judge prompt", () => {
  it("includes the question, transcript, chat and level bar", () => {
    const messages = buildJudgePrompt(session(), readInterview(session()), ["Pick a short code scheme."], "principal");
    const all = messages.map((m) => m.content).join("\n");
    expect(messages[0].role).toBe("system");
    expect(all).toContain("Design a URL shortener.");
    expect(all).toContain("What's the read/write ratio?");
    expect(all).toContain("1. Pick a short code scheme.");
    expect(all).toMatch(/Principal/);
  });

  it("notes time extensions", () => {
    const extended = session({ interview: { baseMinutes: 45, extensions: 2, nudges: [] } as never });
    const all = buildJudgePrompt(extended, readInterview(extended), [], "em")
      .map((m) => m.content)
      .join("\n");
    expect(all).toContain("Time extensions used: 2 of 2");
    expect(all).toContain("allowed time 135 minutes");
  });
});

describe("interview helpers", () => {
  it("adds 45 minutes per extension", () => {
    expect(interviewLimitMs({ baseMinutes: 45, extensions: 2 } as never)).toBe(135 * 60_000);
  });
  it("falls back to EM for an unknown level", () => {
    expect(normalizeTargetLevel("staff")).toBe("staff");
    expect(normalizeTargetLevel("wizard")).toBe("em");
  });
});

describe("sample questions", () => {
  it("has short titles and open-ended prompts", () => {
    expect(SAMPLE_QUESTIONS.length).toBeGreaterThanOrEqual(6);
    expect(AGENT_QUESTIONS.length).toBeGreaterThanOrEqual(6);
    for (const q of [...SAMPLE_QUESTIONS, ...AGENT_QUESTIONS]) {
      expect(q.title.split(" ").length).toBeLessThanOrEqual(4);
      expect(q.full).toMatch(/^Design /);
    }
  });
  it("hands a picked question to the editor once", () => {
    setPendingQuestion(SAMPLE_QUESTIONS[0]);
    expect(takePendingQuestion()).toBe(SAMPLE_QUESTIONS[0]);
    expect(takePendingQuestion()).toBeNull();
  });
});
