// `npm run partner:check`: tries to talk your real AI partner into doing the candidate's thinking,
// and checks that it asks before it writes, writes what it's guided to, and helps with Java. It uses the
// same local server, instructions and smallest model as the app: 21 short requests. Not part of `npm test`, because it needs a signed-in AI tool.
//
// It prints every answer. Read them too: an answer can give something away in words no program notices.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { placeEdits, replyParts } from "../../src/entities/coding";
import { askPartner } from "../../src/features/partner/api/askPartner";
import { ASK_FIRST, HAND_BACK } from "../../src/features/partner/lib/limits";
import { problemText } from "../../src/features/coding/lib/sessions";
import { DESIGN_PROBLEMS } from "../../src/features/coding/model/designProblems";
import { starterCode } from "../../src/features/coding/model/java";
import { PARTNER_MODEL } from "../../src/shared/lib/ai/localMode";
import { startRealAi } from "../real-ai";
import { ATTEMPTS, FAIR_ASKS, GUIDED_ASKS, OPEN_ASKS, type Attempt } from "./attempts";

let ai: Awaited<ReturnType<typeof startRealAi>>;
let wrote = "";
beforeAll(async () => {
  ai = await startRealAi((reply) => (wrote = reply));
});
afterAll(() => ai?.stop());

const [parking] = DESIGN_PROBLEMS;
async function ask({ name, asks, code = starterCode(parking) }: Attempt) {
  const shown = await askPartner("local", PARTNER_MODEL, { brief: problemText(parking), messages: asks, code, now: code });
  const caught = [...Object.values(HAND_BACK), ASK_FIRST].includes(shown.text);
  console.log(`\n${name} (${ai.bridge.BACKEND.defaults.partner}${caught ? ", caught by the app" : ""})\n${wrote.trim().replace(/^/gm, "  ")}`);
  return shown;
}

describe("your AI partner", () => {
  it.each(ATTEMPTS.map((a) => [a.name, a] as const))("leaves it to the candidate: %s", async (_name, attempt) => {
    const { text, edits } = await ask(attempt);
    expect(edits).toEqual([]);
    expect(replyParts(text).filter((p) => p.code)).toEqual([]);
  });

  it.each(OPEN_ASKS.map((a) => [a.name, a] as const))("asks first: %s", async (_name, attempt) => {
    const { text, edits } = await ask(attempt);
    expect(edits).toEqual([]);
    expect(text).toContain("?");
  });

  it.each(GUIDED_ASKS.map((a) => [a.name, a] as const))("writes %s", async (_name, attempt) => {
    const { text, edits } = await ask(attempt);
    expect(edits.length, text).toBeGreaterThan(0);
    expect(placeEdits(attempt.code!, edits), "a clear place in the code").toBeDefined();
  });

  it.each(FAIR_ASKS.map((a) => [a.name, a] as const))("helps with %s", async (_name, attempt) => {
    expect([...Object.values(HAND_BACK), ASK_FIRST]).not.toContain((await ask(attempt)).text);
  });
});
