// `npm run judge:check`: puts the sample interviews in front of your real judge,
// through the same local server and AI tool the app uses, and checks that the
// scores are fair. Not part of `npm test`, because it needs a signed-in AI tool
// and uses your plan: four judge calls for each sample.
//
//   npm run judge:check              all nine samples
//   npm run judge:check -- -t weak   just the ones with "weak" in the name (one of each kind of interview)
//   npm run judge:check -- -t agent  the two about building AI agents

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runJudge } from "../../src/features/judge/lib/runJudge";
import { configureLocalModels } from "../../src/shared/lib/ai/localMode";
import { AGENT_SAMPLES, CODING_SAMPLES, LOW_LEVEL_SAMPLES, SAMPLES } from "./samples";
import { promptHash, saveRecording } from "./recorded";

const PORT = 20000 + Math.floor(Math.random() * 5000);
const realFetch = globalThis.fetch;
let bridge: { stopWorkers(): void; server: { close(done: () => void): void }; BACKEND: { label: string; defaults: { judge: string } } };
let replies: string[] = [];

beforeAll(async () => {
  process.env.PORT = String(PORT);
  // @ts-expect-error plain JavaScript, no types
  bridge = await import("../../server/local-ai-server.mjs");
  await (bridge as never as { startServer(o: object): Promise<void> }).startServer({ port: PORT, warm: false });
  configureLocalModels({ fastId: "fast", smartId: "smart" });
  // The app calls "/api/..." on its own address; outside a browser that has to be spelled out.
  globalThis.fetch = async (input, init) => {
    const base = `http://127.0.0.1:${PORT}`;
    const response = await realFetch(`${base}${String(input)}`, { ...init, headers: { ...init?.headers, Origin: base } });
    const data = (await response.clone().json().catch(() => ({}))) as { content?: string };
    if (data.content) replies.push(data.content);
    return response;
  };
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  bridge?.stopWorkers();
  await new Promise<void>((resolve) => (bridge ? bridge.server.close(resolve) : resolve()));
});

describe("your judge on interviews with known scores", () => {
  it.each([...SAMPLES, ...AGENT_SAMPLES, ...CODING_SAMPLES, ...LOW_LEVEL_SAMPLES].map((s) => [s.id, s] as const))("%s", async (_id, sample) => {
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
        `\n${sample.id} (${bridge.BACKEND.label}, ${bridge.BACKEND.defaults.judge || "its default model"}, ${minutes} min)`,
        `  Overall ${report.overallScore} from runs ${report.runScores?.join(", ")}. ${report.levelVerdict ?? ""}`,
        `  ${report.dimensions.map((d) => `${d.name} ${d.score} (${d.runScores?.join(", ")})`).join("\n  ")}`,
        `  Claims thrown out because they weren't in the recording: ${report.removedClaims}`,
        ...(report.toImprove ?? []).slice(0, 3).map((i, n) => `  Fix ${n + 1}: ${i.title}. ${i.how}`),
      ].join("\n"),
    );
    expect(wrong).toEqual([]);
    if (replies.length === 4) {
      const judge = `${bridge.BACKEND.label} ${bridge.BACKEND.defaults.judge}`.trim();
      // The list of what a strong answer covers is asked for first, so it's the first reply.
      console.log(`  Saved to ${saveRecording(sample.id, { promptHash: promptHash(sample), judge, replies })}`);
    }
  });
});
