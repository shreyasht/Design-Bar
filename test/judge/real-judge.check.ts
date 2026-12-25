// `npm run judge:check`: puts the sample interviews in front of your real judge,
// through the same local server and AI tool the app uses, and checks that the
// scores are fair. Not part of `npm test`, because it needs a signed-in AI tool
// and uses your plan: four judge calls for each sample, three for a leadership round.
//
//   npm run judge:check              all eleven samples
//   npm run judge:check -- -t weak   just the ones with "weak" in the name (one of each kind of interview)
//   npm run judge:check -- -t agent  the two about building AI agents

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runJudge } from "../../src/features/judge/lib/runJudge";
import { configureLocalModels } from "../../src/shared/lib/ai/localMode";
import { AGENT_SAMPLES, CODING_SAMPLES, LEADERSHIP_SAMPLES, LOW_LEVEL_SAMPLES, SAMPLES } from "./samples";
import { startRealAi } from "../real-ai";
import { promptHash, saveRecording } from "./recorded";

let ai: Awaited<ReturnType<typeof startRealAi>>;
let replies: string[] = [];

beforeAll(async () => {
  ai = await startRealAi((reply) => replies.push(reply));
  configureLocalModels({ fastId: "fast", smartId: "smart" });
});
afterAll(() => ai?.stop());

describe("your judge on interviews with known scores", () => {
  it.each([...SAMPLES, ...AGENT_SAMPLES, ...CODING_SAMPLES, ...LOW_LEVEL_SAMPLES, ...LEADERSHIP_SAMPLES].map((s) => [s.id, s] as const))("%s", async (_id, sample) => {
    replies = [];
    const started = Date.now();
    const report = await runJudge("local", "smart", sample.session, () => undefined, sample.level);
    const minutes = ((Date.now() - started) / 60_000).toFixed(1);

    const wrong: string[] = [];
    const compare = (what: string, score: number | undefined, [low, high]: [number, number]) => {
      const fair = score !== undefined && score >= low && score <= high;
      if (!fair) wrong.push(`${what}: got ${score ?? "no score"}, fair is ${low === high ? low : `${low} to ${high}`}`);
    };
    compare("Overall", report.overallScore, sample.overall);
    for (const [area, range] of Object.entries(sample.areas)) {
      compare(area, report.dimensions.find((d) => d.name === area)?.score, range);
    }

    console.log(
      [
        `\n${sample.id} (${ai.bridge.BACKEND.label}, ${ai.bridge.BACKEND.defaults.judge || "its default model"}, ${minutes} min)`,
        `  Overall ${report.overallScore} from runs ${report.runScores?.join(", ")}. ${report.levelVerdict ?? ""}`,
        `  ${report.dimensions.map((d) => `${d.name} ${d.score} (${d.runScores?.join(", ")})`).join("\n  ")}`,
        `  Claims thrown out because they weren't in the recording: ${report.removedClaims}`,
        ...(report.toImprove ?? []).slice(0, 3).map((i, n) => `  Fix ${n + 1}: ${i.title}. ${i.short ?? `(no short line) ${i.how}`}`),
      ].join("\n"),
    );
    expect(wrong).toEqual([]);
    if (replies.length === (sample.session.interview?.leadership ? 3 : 4)) {
      const judge = `${ai.bridge.BACKEND.label} ${ai.bridge.BACKEND.defaults.judge}`.trim();
      // The list of what a strong answer covers is asked for first, so it's the first reply.
      console.log(`  Saved to ${saveRecording(sample.id, { promptHash: promptHash(sample), judge, replies })}`);
    }
  });
});
