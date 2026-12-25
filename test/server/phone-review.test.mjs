// Scorecards on a phone: what another device can and can't get from the read-only server.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { localAddress, phoneReviewState, readScorecards, startPhoneReview, stopPhoneReview } from "../../server/phone-review.mjs";

const root = mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-phone-"));
const dir = path.join(root, "backup");
const dist = path.join(root, "dist");

function write(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
}

function interview(id, { meta = {}, chat, recordings }) {
  write(path.join(dir, "sessions", id, "meta.json"), { id, name: id, ...meta });
  if (chat) write(path.join(dir, "sessions", id, "chat.json"), chat);
  recordings.forEach(({ day, score }) => {
    const at = `2026-12-0${day}T10:00:00.000Z`;
    const file = path.join(dir, "sessions", id, "recordings", `r${day}`);
    write(`${file}.session.json`, { sessionId: `r${day}`, startedAt: at, endedAt: at, durationMs: 60_000, question: `Question ${id}`, transcription: ["private words"] });
    if (score) write(`${file}.judge.json`, { overallScore: score, dimensions: [] });
  });
}

beforeAll(() => {
  write(path.join(dist, "scorecards.html"), "<p>the page</p>");
  write(path.join(dist, "assets", "app-1.js"), "1");
  write(path.join(dist, "index.html"), "<p>the whole app</p>");
  interview("gift-card", { meta: { kind: "coding" }, chat: { interviewQuestion: "Gift Card" }, recordings: [{ day: 1, score: 2 }, { day: 3, score: 4 }, { day: 4 }] });
  interview("news-feed", { recordings: [{ day: 2, score: 3 }] });
  interview("parking-lot", { meta: { kind: "low-level-design" }, recordings: [{ day: 1, score: 4 }] });
  interview("not-scored", { recordings: [{ day: 5 }] });
  write(path.join(dir, "sessions", "news-feed", "recordings", "broken.judge.json"), "{");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("reading the backup", () => {
  it("gives the latest scorecard of each scored interview, newest first, without the transcript", async () => {
    const cards = await readScorecards(dir);
    expect(cards.map((c) => [c.title, c.kind, c.report.overallScore])).toEqual([["Gift Card", "coding", 4], ["news-feed", "system-design", 3], ["parking-lot", "low-level-design", 4]]);
    expect(cards[0].question).toBe("Question gift-card");
    expect(JSON.stringify(cards)).not.toContain("private words");
  });

  it("is empty when there's no backup yet", async () => {
    expect(await readScorecards(path.join(root, "nowhere"))).toEqual([]);
  });
});

describe("the computer's address", () => {
  const v4 = (address, internal = false) => ({ family: "IPv4", address, internal });
  it("prefers the home network to a VPN, and never offers a public address", () => {
    expect(localAddress({ lo0: [v4("127.0.0.1", true)], utun3: [v4("10.8.0.2")], en0: [v4("192.168.1.20")] })).toBe("192.168.1.20");
    expect(localAddress({ lo0: [v4("127.0.0.1", true)], en0: [v4("203.0.113.9")] })).toBeUndefined();
  });
});

describe("what a phone can reach", () => {
  let on;
  const unlock = (code) => fetch(`${on.url}/api/unlock`, { method: "POST", body: code });
  const wrong = () => (on.code === "000000" ? "111111" : "000000");

  beforeEach(async () => {
    on = await startPhoneReview({ dir, dist, port: 0, address: "127.0.0.1" });
  });
  afterEach(() => stopPhoneReview());

  it("shows the page, but no scorecard before the code", async () => {
    expect(await (await fetch(on.url)).text()).toContain("the page");
    expect((await fetch(`${on.url}/assets/app-1.js`)).status).toBe(200);
    expect((await fetch(`${on.url}/api/scorecards`)).status).toBe(401);
    expect((await fetch(`${on.url}/api/scorecards`, { headers: { Cookie: "solve_out_loud_phone=" } })).status).toBe(401);
  });

  it("shows the scorecards after the right code", async () => {
    const res = await unlock(on.code);
    const cookie = res.headers.get("set-cookie");
    expect(cookie).toMatch(/HttpOnly; SameSite=Strict/);
    const cards = await fetch(`${on.url}/api/scorecards`, { headers: { Cookie: cookie.split(";")[0] } });
    expect((await cards.json()).map((c) => c.title)).toEqual(["Gift Card", "news-feed", "parking-lot"]);
  });

  it("switches itself off after five wrong codes", async () => {
    for (let i = 0; i < 5; i++) expect((await unlock(wrong())).status).toBe(403);
    await expect.poll(() => phoneReviewState()).toEqual({ on: false });
    await expect(unlock(on.code)).rejects.toThrow();
  });

  it("has none of the app's own abilities, even with the code", async () => {
    const cookie = (await unlock(on.code)).headers.get("set-cookie").split(";")[0];
    for (const url of ["/api/chat", "/api/run", "/api/transcribe", "/api/tts", "/api/feedback", "/api/phone", "/api/backup/trash", "/api/scorecards"]) {
      expect((await fetch(on.url + url, { method: "POST", headers: { Cookie: cookie }, body: "{}" })).status, url).toBe(405);
    }
    for (const url of ["/api/backup/list", "/api/backup/file?path=index.json", "/api/config", "/index.html", "/assets/..%2findex.html", "/assets/%2e%2e/index.html"]) {
      expect((await fetch(on.url + url, { headers: { Cookie: cookie } })).status, url).toBe(404);
    }
  });

  it("refuses a website that points its own name here", async () => {
    const status = await new Promise((resolve, reject) => {
      const { port } = new URL(on.url);
      http.get({ host: "127.0.0.1", port, path: "/", headers: { Host: "evil.example" } }, (res) => resolve(res.resume().statusCode)).on("error", reject);
    });
    expect(status).toBe(403);
  });

  it("asks for a new code each time it's switched on", async () => {
    const old = (await unlock(on.code)).headers.get("set-cookie").split(";")[0];
    on = await startPhoneReview({ dir, dist, port: 0, address: "127.0.0.1" });
    expect((await fetch(`${on.url}/api/scorecards`, { headers: { Cookie: old } })).status).toBe(401);
  });
});
