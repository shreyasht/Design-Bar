import { describe, expect, it } from "vitest";
import "./setup";
import { allLines, readInterview } from "../../src/features/judge/lib/timeline";
import { buildJudgePrompt } from "../../src/features/judge/api/buildJudgePrompt";
import type { RecordingSession } from "../../src/entities/recording";
import { InterviewBuilder, ms } from "../judge/builder";
import { SAMPLES } from "../judge/samples";

const build = (minutes = 45) => new InterviewBuilder({ id: "t", title: "T", question: "Design a parking garage.", minutes });
const texts = (session: RecordingSession) => allLines(readInterview(session)).map((l) => l.text);
const prompt = (session: RecordingSession) =>
  buildJudgePrompt(session, readInterview(session), [], "em").map((m) => m.content).join("\n");

describe("the interview as the judge reads it", () => {
  it("keeps every word of a long interview", () => {
    const b = build(90);
    // Far past the old limits of 200 events and 60 chat lines.
    for (let i = 0; i < 80; i++) {
      const at = `${i}:00`;
      b.say(at, `Point number ${i} is about garage level ${i}.`).asks(`${i}:20`, `Why level ${i}?`).fidget(`${i}:30`, 10, "a");
    }
    const session = b.build();
    expect(session.events.length).toBeGreaterThan(900);
    const all = prompt(session);
    for (let i = 0; i < 80; i++) {
      expect(all).toContain(`Point number ${i} is about garage level ${i}.`);
      expect(all).toContain(`Why level ${i}?`);
    }
  });

  it("puts talk and drawing on one clock, and leaves out nudged boxes", () => {
    const session = build()
      .say("1:00", "Cars come in through the gate.")
      .box("2:00", "gate", "Gate", 0, 0)
      .box("2:05", "db", "Spots DB", 400, 0)
      .arrow("2:10", "gate", "db", "find a spot")
      .fidget("3:00", 50, "gate")
      .say("4:00", "Then the gate asks the spots database for a free one.")
      .build();
    const all = prompt(session);
    expect(all).toMatch(/\[L1 01:00\] Candidate: Cars come in/);
    expect(all).toMatch(/\[L2 02:00\] Canvas: drew Gate.*drew Spots DB.*connected Gate -> Spots DB: find a spot/);
    expect(all).toMatch(/\[L3 04:00\] Candidate: Then the gate/);
    expect(all).toContain("Gate -> Spots DB: find a spot");
    expect(all).not.toContain("Moved rectangle");
  });

  it("drops the interviewer's own voice picked up by the microphone", () => {
    const session = build()
      .asks("5:00", "How do you stop two cars getting the same spot?")
      .say("5:03", "how do you stop two cars getting the same spot")
      .say("5:20", "I'd reserve the spot in one atomic update.")
      .build();
    const lines = allLines(readInterview(session));
    expect(lines.filter((l) => l.source === "candidate").map((l) => l.text)).toEqual(["I'd reserve the spot in one atomic update."]);
  });

  it("doesn't repeat a spoken turn the transcript has, but keeps one it missed", () => {
    const session = build().say("3:00", "I'd use a queue at the entrance.").build();
    const turn = (at: string, summary: string) => ({ seq: 0, elapsedMs: ms(at), action: "candidate_question" as const, summary });
    session.events.push(
      turn("3:05", "[voice] I'd use a queue at the entrance"),
      turn("9:00", "[voice] The transcript never caught this sentence at all"),
      turn("10:00", "[text] Can I assume one garage?"),
    );
    const all = texts(session);
    expect(all.filter((t) => t.includes("queue at the entrance"))).toHaveLength(1);
    expect(all).toContain("The transcript never caught this sentence at all");
    expect(all).toContain("Can I assume one garage?");
  });

  it("keeps chat from just before the recording, not from last week", () => {
    const session = build().say("0:10", "Let's start.").build();
    session.chatHistory = [
      { id: "1", role: "user", text: "A question from an old practice run", timestamp: "2025-12-29T10:00:00.000Z" },
      { id: "2", role: "user", text: "How many levels does the garage have?", timestamp: "2026-01-05T09:58:00.000Z" },
      { id: "3", role: "assistant", text: "Say five levels.", timestamp: "2026-01-05T09:58:20.000Z" },
    ] as RecordingSession["chatHistory"];
    const interview = readInterview(session);
    expect(interview.before.map((l) => l.text)).toEqual(["How many levels does the garage have?", "Say five levels."]);
  });

  it("copes with an empty recording", () => {
    const all = prompt(build(1).build());
    expect(all).toContain("(nothing drawn)");
    expect(all).toContain("(nothing was said or drawn)");
  });
});

describe("phases", () => {
  const titles = (s: RecordingSession) => readInterview(s).phases.map((p) => p.title);

  it("finds all five in a full interview, in order and without gaps", () => {
    const { session } = SAMPLES[0];
    const { phases } = readInterview(session);
    expect(titles(session)).toEqual(["Requirements and scope", "Estimates", "High-level design", "Deep dive", "Wrap-up"]);
    expect(phases[0].startMs).toBe(0);
    for (let i = 1; i < phases.length; i++) expect(phases[i].startMs).toBe(phases[i - 1].endMs);
    expect(phases[phases.length - 1].endMs).toBe(session.durationMs);
  });

  // Written after the split was tuned, so it isn't fitted to this one.
  it("works on an interview it wasn't tuned on", () => {
    const session = build(44)
      .say("0:30", "So, a parking garage. Who uses this, drivers or the staff at the garage too?")
      .asks("0:50", "Both.")
      .say("1:10", "Okay. Drivers should be able to find a spot, park and pay. Staff need to see which level is full. I'll skip monthly passes.")
      .say("5:00", "Let me do some numbers. Say 500 garages with 1,000 spots each, so half a million spots, and maybe 2 million cars a day.")
      .say("6:10", "That's about 25 entries a second, maybe 100 at peak in the morning.")
      .say("8:30", "I'll draw it now.")
      .box("9:00", "gate", "Gate", 0, 0)
      .box("9:30", "api", "Garage API", 300, 0)
      .box("10:00", "db", "Postgres", 600, 0)
      .arrow("10:20", "gate", "api")
      .arrow("10:40", "api", "db")
      .say("11:00", "The gate calls the garage API, and that keeps spots and tickets in Postgres, one table each.")
      .say("16:00", "And payment goes to an outside provider.")
      .asks("20:00", "Two cars arrive at the same moment and there's one spot left. What happens?")
      .say("20:20", "That's a race. I'd lock the row for the spot, or do a conditional update, and only one of them wins.")
      .say("27:00", "If the network at a garage goes down, the gate has to keep working, so it falls back to a local counter and syncs later.")
      .asks("33:00", "How does it sync without double counting?")
      .say("33:30", "Every entry has its own id, so replays are idempotent.")
      .asks("41:00", "We have a few minutes left.")
      .say("41:20", "Sure, let me sum up. Gates talk to one API, a spot is claimed with a conditional update, and gates survive losing the network.")
      .build();
    const { phases } = readInterview(session);
    expect(phases.map((p) => p.title)).toEqual(["Requirements and scope", "Estimates", "High-level design", "Deep dive", "Wrap-up"]);
    const within = (title: string, from: string, to: string) => {
      const start = phases.find((p) => p.title === title)!.startMs;
      expect(start, title).toBeGreaterThanOrEqual(ms(from));
      expect(start, title).toBeLessThanOrEqual(ms(to));
    };
    within("Estimates", "2:00", "5:00");
    within("High-level design", "6:30", "9:00");
    within("Deep dive", "16:30", "20:30");
    within("Wrap-up", "40:00", "41:30");
  });

  it("calls the first ten minutes requirements when the interview stops there", () => {
    const session = build(10)
      .say("1:00", "What features do users need?")
      .asks("1:20", "Parking and paying.")
      .say("3:00", "And is reserving a spot ahead of time in scope?")
      .asks("3:20", "No.")
      .build();
    expect(titles(session)).toEqual(["Requirements and scope"]);
  });
});
