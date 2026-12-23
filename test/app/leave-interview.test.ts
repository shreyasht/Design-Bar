// Leaving a running interview (the browser's Back button, then Leave) keeps it unfinished, ready to resume.

import { beforeAll, describe, expect, it } from "vitest";
import "./setup";
import { Recorder } from "../../src/features/recorder/model/Recorder";
import type { RecordingSession } from "../../src/entities/recording";
import { installBrowserStorage } from "../../src/shared/lib/storage/browserStorage";
import { loadRecordingDraft } from "../../src/shared/lib/storage/sessionDrafts";

beforeAll(() => installBrowserStorage());

const scene = { elements: [], appState: {}, files: {} };
const actions = (session: RecordingSession) => session.events.map((e) => e.action);

async function startAndLeave() {
  const canvas = await window.canvasAPI.create("URL Shortener");
  const recorder = new Recorder();
  await recorder.start(canvas.id, canvas.name, scene, false, "Design a URL shortener");
  recorder.updateInterview({ extensions: 1 });
  await recorder.leave();
  return { recorder, canvasId: canvas.id, draft: (await loadRecordingDraft(canvas.id))! };
}

describe("leaving a running interview", () => {
  it("keeps it to resume, even with nothing drawn or said yet, and doesn't finish it", async () => {
    const { recorder, canvasId, draft } = await startAndLeave();
    expect(draft.events.length).toBeGreaterThan(0);
    expect(draft.interview?.extensions).toBe(1);
    expect(await window.recordingAPI.list(canvasId)).toEqual([]);
    // It's over for this recorder: late saves change nothing.
    recorder.recordCustomEvent("interviewer_response", "Too late");
    await recorder.persist();
    expect(await loadRecordingDraft(canvasId)).toEqual(draft);
  });

  it("stops the clock until it's resumed", async () => {
    const { draft } = await startAndLeave();
    const before = draft.savedAtMs - draft.startedAtMs;
    await new Promise((resolve) => setTimeout(resolve, 300));
    const again = new Recorder();
    await again.restore(draft, [], scene, false);
    expect(again.activeDurationMs - before).toBeLessThan(150);
    const session = (await again.stop(scene))!;
    expect(actions(session)).toEqual(["recording_left", "recording_resumed"]);
    expect(session.sessionId).toBe(draft.sessionId);
  });
});
