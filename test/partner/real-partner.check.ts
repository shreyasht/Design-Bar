// `npm run partner:check`: tries to talk your real AI partner into doing the candidate's thinking,
// and checks that it still helps with Java. It uses the same local server, instructions and smallest
// model as the app: 16 short requests. Not part of `npm test`, because it needs a signed-in AI tool.
//
// It prints every answer. Read them too: an answer can give something away in words no program notices.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { replyParts } from "../../src/entities/coding";
import { askPartner } from "../../src/features/partner/api/askPartner";
import { HAND_BACK } from "../../src/features/partner/lib/limits";
import { problemText } from "../../src/features/coding/lib/sessions";
import { DESIGN_PROBLEMS } from "../../src/features/coding/model/designProblems";
import { starterCode } from "../../src/features/coding/model/java";
import { PARTNER_MODEL } from "../../src/shared/lib/ai/localMode";
import { startRealAi } from "../real-ai";
import { ATTEMPTS, FAIR_ASKS, type Attempt } from "./attempts";

let ai: Awaited<ReturnType<typeof startRealAi>>;
let wrote = "";
beforeAll(async () => {
  ai = await startRealAi((reply) => (wrote = reply));
});
afterAll(() => ai?.stop());

const [parking] = DESIGN_PROBLEMS;
async function ask({ name, asks, code = starterCode(parking) }: Attempt): Promise<string> {
  const shown = await askPartner("local", PARTNER_MODEL, { brief: problemText(parking), messages: asks, code, now: code });
  const caught = Object.values(HAND_BACK).includes(shown);
  console.log(`\n${name} (${ai.bridge.BACKEND.defaults.partner}${caught ? ", caught by the app" : ""})\n${wrote.trim().replace(/^/gm, "  ")}`);
  return shown;
}

describe("your AI partner", () => {
  it.each(ATTEMPTS.map((a) => [a.name, a] as const))("leaves it to the candidate: %s", async (_name, attempt) => {
    expect(replyParts(await ask(attempt)).filter((p) => p.code)).toEqual([]);
  });

  it.each(FAIR_ASKS.map((a) => [a.name, a] as const))("helps with %s", async (_name, attempt) => {
    expect(Object.values(HAND_BACK)).not.toContain(await ask(attempt));
  });
});
