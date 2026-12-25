// The app used to be called Design Bar. Someone who updates keeps their config, backups and choices.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { resolveBackend } from "../../server/ai-backends.mjs";
import { findConfigFile } from "../../server/config-file.mjs";

const TEST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temps = [];
const temp = () => {
  temps.push(mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-old-")));
  return temps.at(-1);
};
afterAll(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** Start a copy of the server in a folder with these files, for a home folder with these files. */
async function withServer({ repo = {}, home = {} }, fn) {
  const root = temp();
  const homeDir = temp();
  cpSync(path.join(TEST, "..", "server"), path.join(root, "server"), { recursive: true });
  for (const [dir, files] of [[root, repo], [homeDir, home]]) {
    for (const [name, value] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), JSON.stringify(value));
    }
  }
  const port = 35000 + Math.floor(Math.random() * 5000);
  const env = { ...process.env, HOME: homeDir, USERPROFILE: homeDir, PORT: String(port) };
  for (const name of ["claude", "codex"]) env[`${name.toUpperCase()}_BIN`] = path.join(TEST, "fixtures", `fake-${name}.mjs`);
  env.WHISPER_PYTHON = env.TTS_PYTHON = path.join(TEST, "fixtures", "fake-python.mjs");
  for (const name of ["SOLVE_OUT_LOUD_CONFIG", "DESIGN_BAR_CONFIG", "SOLVE_OUT_LOUD_BACKEND", "DESIGN_BAR_BACKEND"]) delete env[name];
  const child = spawn(process.execPath, [path.join(root, "server", "local-ai-server.mjs")], { env });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  try {
    for (let i = 0; i < 200 && !log.includes("running at"); i++) await new Promise((r) => setTimeout(r, 50));
    const base = `http://127.0.0.1:${port}`;
    const get = async (url) => (await fetch(base + url)).json();
    const put = (url, body) => fetch(base + url, { method: "PUT", headers: { Origin: base }, body });
    await fn({ get, put, homeDir });
  } finally {
    child.kill();
  }
}

const interview = {
  "DesignBar/sessions/c1/meta.json": { id: "c1", name: "Old interview", createdAt: "2026-12-20", updatedAt: "2026-12-20" },
  "DesignBar/sessions/c1/canvas.excalidraw": { type: "excalidraw" },
  "DesignBar/sessions/c1/recordings/s1.session.json": { sessionId: "s1" },
  "DesignBar/sessions/c1/recordings/s1.judge.json": { score: 3 },
};

describe("someone who used Design Bar", () => {
  it("keeps their backup folder, also in a fresh browser that only knows the new default", async () => {
    await withServer({ home: interview }, async ({ get, put, homeDir }) => {
      expect((await get("/api/config")).settings).toEqual({ backupDir: "~/DesignBar" });
      for (const dir of ["", "?dir=~/SolveOutLoud", "?dir=~/DesignBar"]) {
        const list = await get(`/api/backup/list${dir}`);
        expect(list.dir).toBe(path.join(homeDir, "DesignBar"));
        expect(list.canvases).toMatchObject([{ id: "c1", meta: { name: "Old interview" }, hasCanvas: true, recordings: [{ sessionId: "s1", hasJudge: true }] }]);
      }
      expect((await put("/api/backup/write?dir=~/SolveOutLoud&path=sessions/c2/meta.json", "{}")).status).toBe(200);
      expect(existsSync(path.join(homeDir, "DesignBar", "sessions", "c2", "meta.json"))).toBe(true);
      expect((await get("/api/health")).backup.detail).toContain("DesignBar");
      expect(existsSync(path.join(homeDir, "SolveOutLoud"))).toBe(false);
    });
  });

  it("keeps the settings and AI tool in design-bar.config.json", async () => {
    const settings = { appName: "My Room", backupDir: "~/MyRoom" };
    const old = { "design-bar.config.json": { ai: { backend: "codex" }, allowCodeRunning: false, settings } };
    await withServer({ repo: old, home: interview }, async ({ get, homeDir }) => {
      expect((await get("/api/config")).settings).toEqual(settings);
      expect((await get("/api/ai")).backend).toBe("codex");
      const health = await get("/api/health");
      expect(health.codeRunning.detail).toBe("Running code is turned off in design-bar.config.json.");
      expect((await get("/api/backup/info?dir=~/MyRoom")).dir).toBe(path.join(homeDir, "MyRoom"));
    });
  });
});

describe("someone new", () => {
  it("gets the new names", async () => {
    await withServer({}, async ({ get, homeDir }) => {
      expect((await get("/api/config")).settings).toEqual({});
      expect((await get("/api/backup/info?dir=~/SolveOutLoud")).dir).toBe(path.join(homeDir, "SolveOutLoud"));
      expect((await get("/api/health")).backup.detail).toContain("SolveOutLoud");
      expect(existsSync(path.join(homeDir, "DesignBar"))).toBe(false);
    });
  });
});

describe("config file and environment", () => {
  it("takes the old file until there's a new one", () => {
    const root = temp();
    const file = path.join(root, "solve-out-loud.config.json");
    const old = path.join(root, "design-bar.config.json");
    expect(findConfigFile(root)).toBe(file);
    writeFileSync(old, "{}");
    expect(findConfigFile(root)).toBe(old);
    writeFileSync(file, "{}");
    expect(findConfigFile(root)).toBe(file);
    expect(findConfigFile(root, { DESIGN_BAR_CONFIG: "/x.json" })).toBe("/x.json");
  });

  it("still reads the old variable for the AI tool", () => {
    expect(resolveBackend({}, { DESIGN_BAR_BACKEND: "codex" }).name).toBe("codex");
    expect(resolveBackend({}, { DESIGN_BAR_BACKEND: "codex", SOLVE_OUT_LOUD_BACKEND: "claude" }).name).toBe("claude");
  });

  it("keeps an old config file out of git", () => {
    expect(readFileSync(path.join(TEST, "..", ".gitignore"), "utf8")).toMatch(/^design-bar\.config\.json$/m);
  });
});
