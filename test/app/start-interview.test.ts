// What Hobbs opens with, and what's left of an interview that was started by mistake.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { designOpening, shouldReask } from "../../src/features/chatbot";
import { QUESTIONS } from "../../src/features/questions";
import { Recorder } from "../../src/features/recorder/model/Recorder";
import { installBrowserStorage } from "../../src/shared/lib/storage/browserStorage";
import { loadRecordingDraft } from "../../src/shared/lib/storage/sessionDrafts";

describe("the welcome in a system design interview", () => {
  it("says the problem, for every problem on the list", () => {
    for (const q of QUESTIONS) {
      const line = designOpening("Hobbs", q.title, q.full);
      expect(line).toMatch(/^Hi, I'm Hobbs\. Welcome to your interview\. Here's the problem\. Design /);
      expect(line).toContain(q.full);
      // He'd ask it again after a silence, and this is when you read.
      expect(shouldReask({ lastAssistantText: line, quietMs: 60_000, idleSeconds: 20, alreadyReasked: false })).toBe(false);
    }
  });

  it("doesn't read a page of requirements aloud", () => {
    expect(designOpening("Hobbs", "Ride App", "Design a ride app\n\n- riders\n- drivers")).toContain("Here's the problem. Design a ride app. Ask");
    expect(designOpening("Hobbs", "Ride App", `Design ${"a very long thing ".repeat(20)}`)).toContain("Today's problem is Ride App.");
  });

  it("works without a problem on the board", () => {
    expect(designOpening("Ada", "", "")).toBe(
      "Hi, I'm Ada. Welcome to your interview. There's no problem on the board yet, so tell me what you'd like to design today.",
    );
  });
});

describe("an interview started by mistake", () => {
  beforeAll(() => installBrowserStorage());
  beforeEach(() => vi.useRealTimers());
  const scene = { elements: [], appState: {}, files: {} };

  async function startWithWelcome() {
    const canvas = await window.canvasAPI.create("URL Shortener");
    const recorder = new Recorder();
    await recorder.start(canvas.id, canvas.name, scene, false, "Design a URL shortener");
    recorder.recordCustomEvent("interviewer_response", "Hi, I'm Hobbs.");
    await recorder.persist();
    return { recorder, canvasId: canvas.id };
  }

  it("is dropped when only Hobbs spoke, so there's nothing to score", async () => {
    const { recorder, canvasId } = await startWithWelcome();
    expect(await recorder.stop(scene)).toBeUndefined();
    expect(await window.recordingAPI.list(canvasId)).toEqual([]);
    expect(await loadRecordingDraft(canvasId)).toBeUndefined();
  });

  it("is kept once you said something, or after a minute", async () => {
    const said = await startWithWelcome();
    said.recorder.recordCustomEvent("candidate_question", "How many users?");
    expect((await said.recorder.stop(scene))?.events).toHaveLength(2);

    const quiet = await startWithWelcome();
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
    expect((await quiet.recorder.stop(scene))?.events).toHaveLength(1);
    vi.restoreAllMocks();
  });
});
