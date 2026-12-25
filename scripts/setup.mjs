#!/usr/bin/env node
// One-step setup for Solve Out Loud's local mode: `npm run setup`.
//
// Checks Node, installs the npm packages, finds a usable Python, creates the
// .venv-whisper folder, installs Whisper and Kokoro into it, downloads both
// models, and checks the AI tool and Java (only needed to run code in coding interviews). Everything goes into this folder or your user
// cache, so no admin rights are needed. Each problem comes with a plain fix.
//
// Options: --skip-models (don't download models), --yes (no questions; same as now),
// --codex or --claude (use that AI tool from now on: `npm run setup:codex`, `npm run setup:claude`).

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveBackend } from "../server/ai-backends.mjs";
import { findJava } from "../server/code-runner.mjs";
import { CONFIG_FILE, CONFIG_NAME } from "../server/config-file.mjs";
import { codexStatus } from "../server/codex.mjs";
import { forSpawn } from "../server/windows.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const VENV = path.join(ROOT, ".venv-whisper");
const VENV_PY = path.join(VENV, IS_WIN ? "Scripts\\python.exe" : "bin/python");
const SKIP_MODELS = process.argv.includes("--skip-models");

const results = [];
const green = (s) => (process.stdout.isTTY ? `\x1b[32m${s}\x1b[0m` : s);
const red = (s) => (process.stdout.isTTY ? `\x1b[31m${s}\x1b[0m` : s);
const bold = (s) => (process.stdout.isTTY ? `\x1b[1m${s}\x1b[0m` : s);

function step(title) {
  console.log(`\n${bold(`== ${title}`)}`);
}
function pass(name, detail) {
  results.push({ name, ok: true, detail });
  console.log(`${green("✓")} ${name}${detail ? `: ${detail}` : ""}`);
}
function fail(name, detail, fix) {
  results.push({ name, ok: false, detail, fix });
  console.log(`${red("✗")} ${name}: ${detail}\n  How to fix: ${fix}`);
}

/** Run a command; `show` streams its output (progress bars, downloads). */
function run(cmd, args, { show = false, cwd = ROOT } = {}) {
  const start = forSpawn(cmd, args);
  const r = spawnSync(start.cmd, start.args, {
    cwd,
    encoding: "utf8",
    stdio: show ? "inherit" : "pipe",
    shell: start.shell,
    windowsHide: true,
  });
  return { ok: r.status === 0, code: r.status, out: `${r.stdout || ""}${r.stderr || ""}`.trim(), error: r.error };
}

function readConfig() {
  if (!existsSync(CONFIG_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_FILE, "utf8"));
  } catch (err) {
    fail("Config file", `${CONFIG_NAME} isn't valid JSON (${err.message})`, "Fix the file or delete it; it's optional.");
    return null;
  }
}

// ---- 1. Node and npm packages ----
step("Node.js and app packages");
const major = Number(process.versions.node.split(".")[0]);
if (major >= 20) pass("Node.js", process.versions.node);
else fail("Node.js", `version ${process.versions.node} is too old`, "Install Node.js 20 or newer from https://nodejs.org (or `brew install node`).");

// After an update there can be new packages, so look for each one.
const { dependencies, devDependencies } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
if (Object.keys({ ...dependencies, ...devDependencies }).every((name) => existsSync(path.join(ROOT, "node_modules", name)))) {
  pass("npm packages", "already installed");
} else {
  console.log("Installing npm packages (npm ci)...");
  const r = run(IS_WIN ? "npm.cmd" : "npm", ["ci"], { show: true });
  if (r.ok) pass("npm packages", "installed");
  else fail("npm packages", "npm ci failed", "Read the npm error above. Deleting node_modules and running `npm ci` again often helps.");
}

// ---- 2. Python ----
step("Python (for Whisper and Kokoro)");
// No % here: Windows' shell reads it as a variable.
const PRINT_VERSION = "import sys; print(*sys.version_info[:2], sep='.')";
function pythonVersion(cmd) {
  const r = run(cmd, ["-c", PRINT_VERSION]);
  if (!r.ok) return null;
  const [maj, min] = r.out.split("\n").pop().split(".").map(Number);
  return { cmd, maj, min, text: `${maj}.${min}` };
}
const usable = (v) => v && v.maj === 3 && v.min >= 10 && v.min <= 13;

let python = null;
if (existsSync(VENV_PY)) {
  const v = pythonVersion(VENV_PY);
  if (usable(v)) python = v;
  else console.log(`The existing .venv-whisper uses Python ${v?.text ?? "?"}; Kokoro needs 3.10 to 3.13.`);
}
if (!python) {
  const candidates = IS_WIN
    ? ["py -3.12", "py -3.13", "py -3.11", "py -3.10", "python"]
    : ["python3.12", "python3.13", "python3.11", "python3.10", "python3", "python"];
  let seen = null;
  for (const c of candidates) {
    const [cmd, ...pre] = c.split(" ");
    const r = run(cmd, [...pre, "-c", PRINT_VERSION]);
    if (!r.ok) continue;
    const [maj, min] = r.out.split("\n").pop().split(".").map(Number);
    const v = { cmd, pre, maj, min, text: `${maj}.${min}` };
    seen ??= v;
    if (usable(v)) {
      python = v;
      break;
    }
  }
  if (python) pass("Python", `${python.text} (${[python.cmd, ...python.pre].join(" ")})`);
  else
    fail(
      "Python",
      seen ? `found Python ${seen.text}, but Kokoro needs 3.10 to 3.13` : "no Python 3 found",
      IS_MAC
        ? "Install Python 3.12: `brew install python@3.12`, or the installer from https://www.python.org/downloads/ (no admin needed for Homebrew)."
        : IS_WIN
          ? "Install Python 3.12 from https://www.python.org/downloads/ (tick \"Add python.exe to PATH\")."
          : "Install Python 3.12 with your package manager (e.g. `sudo apt install python3.12 python3.12-venv`) or with pyenv.",
    );
} else {
  pass("Python", `${python.text} in .venv-whisper`);
}

// ---- 3. Virtual environment and packages ----
let venvOk = existsSync(VENV_PY) && usable(pythonVersion(VENV_PY));
if (python && !venvOk) {
  step("Creating .venv-whisper");
  const r = run(python.cmd, [...(python.pre || []), "-m", "venv", "--clear", VENV], { show: true });
  venvOk = r.ok && existsSync(VENV_PY);
  if (venvOk) pass("Python environment", ".venv-whisper created");
  else
    fail(
      "Python environment",
      "couldn't create .venv-whisper",
      IS_MAC || IS_WIN ? "Reinstall Python from python.org or Homebrew." : "Install the venv module, e.g. `sudo apt install python3-venv`.",
    );
}
if (venvOk) {
  step("Installing Whisper and Kokoro into .venv-whisper");
  run(VENV_PY, ["-m", "pip", "install", "--upgrade", "pip"], { show: false });
  const r = run(VENV_PY, ["-m", "pip", "install", "-r", path.join(ROOT, "server", "requirements.txt")], { show: true });
  if (r.ok) pass("Whisper and Kokoro packages", "installed");
  else
    fail(
      "Whisper and Kokoro packages",
      "pip install failed",
      "Check your internet connection and read the pip error above. Behind a company proxy, set HTTPS_PROXY first.",
    );
}

// ---- 4. Models ----
if (venvOk) {
  step("Whisper (speech to text)");
  const check = run(VENV_PY, [path.join(ROOT, "server", "transcribe.py"), "--check"]);
  if (!check.ok) {
    fail("Whisper", check.out.split("\n").pop() || "check failed", "Run `npm run setup` again; if it repeats, delete .venv-whisper and retry.");
  } else if (SKIP_MODELS) {
    pass("Whisper", "installed (model downloads on first use)");
  } else {
    console.log(`Downloading the Whisper model (${process.env.WHISPER_MODEL || "base"}, about 150 MB for base) if needed...`);
    const dl = run(VENV_PY, [path.join(ROOT, "server", "transcribe.py"), "--download"], { show: true });
    if (dl.ok) pass("Whisper", `model ${process.env.WHISPER_MODEL || "base"} ready`);
    else fail("Whisper", "the model download failed", "Check your internet connection and run `npm run setup` again.");
  }

  step("Kokoro (Hobbs's voice)");
  if (SKIP_MODELS) {
    pass("Kokoro", "skipped (downloads with `npm run local:check`)");
  } else {
    console.log("Checking Kokoro and downloading its model (about 355 MB) if needed...");
    const k = run(VENV_PY, [path.join(ROOT, "server", "tts.py"), "--check"], { show: true });
    if (k.ok) pass("Kokoro", "voice ready");
    else
      fail(
        "Kokoro",
        "not ready (the app will use the browser's voice instead)",
        "Check your internet connection and run `npm run setup` again. Optional: KOKORO_MODEL=int8 uses a smaller 114 MB model.",
      );
  }
}

// ---- 5. AI tool ----
step("AI tool");
const claude = process.env.CLAUDE_BIN || "claude";
const found = (command) => run(command, ["--version"]).ok;
const config = readConfig();
if (config) {
  // Asked for by name, or the only one here on a computer where nothing was chosen yet.
  let choice = ["codex", "claude"].find((name) => process.argv.includes(`--${name}`));
  const chosen = process.env.SOLVE_OUT_LOUD_BACKEND || process.env.DESIGN_BAR_BACKEND || config.ai?.backend;
  if (!choice && !chosen && !found(claude) && found(process.env.CODEX_BIN || "codex")) choice = "codex";
  if (choice && choice !== config.ai?.backend) {
    // Model names chosen for a tool that's no longer supported mean nothing to this one.
    config.ai = ["pi", "custom"].includes(config.ai?.backend) ? { backend: choice } : { ...config.ai, backend: choice };
    writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`);
    console.log(`Solve Out Loud now uses ${choice === "codex" ? "Codex" : "Claude Code"} (saved in ${CONFIG_NAME}).`);
  }
}
let backend;
try {
  backend = resolveBackend(config ?? {}, process.env);
} catch (err) {
  fail("AI tool", err.message, `Run "npm run setup:claude" or "npm run setup:codex", or fix ${CONFIG_NAME} yourself (see README).`);
}
if (backend?.name === "codex") {
  const { ok, detail } = await codexStatus(backend.defaults);
  if (ok) pass("Codex", detail);
  else
    fail(
      "Codex",
      detail,
      "Install or update Codex (https://learn.chatgpt.com/docs/codex/cli), run `codex` once to sign in, then run `npm run setup` again. If it's installed somewhere unusual, set CODEX_BIN to its full path.",
    );
} else if (backend) {
  const r = run(claude, ["--version"]);
  if (r.ok) {
    pass("Claude Code", `${r.out.split("\n")[0] || "found"}`);
    console.log("  Make sure Claude Code is signed in with your plan: run `claude` once and follow the sign-in.");
  } else {
    fail(
      "Claude Code",
      "the `claude` command wasn't found",
      "Install Claude Code (https://code.claude.com), run `claude` once to sign in, then run `npm run setup` again. If it's installed somewhere unusual, set CLAUDE_BIN to its full path. Using Codex instead? Run `npm run setup:codex`.",
    );
  }
}

// ---- 6. Java, for running your code in coding interviews ----
step("Java (optional, for coding interviews)");
const java = findJava();
if (java.ok) pass("Java", java.version);
else {
  console.log(`- ${java.detail.replace(/, then press Check again\.$/, ".")}`);
  console.log("  Everything else works without it: you can still do coding interviews and get them scored.");
}

// ---- Summary ----
const failed = results.filter((r) => !r.ok);
console.log(`\n${bold("== Summary")}`);
for (const r of results) console.log(`${r.ok ? green("✓") : red("✗")} ${r.name}`);
if (failed.length === 0) {
  console.log(`\n${green("All set.")} Start Solve Out Loud with: ${bold("npm run local")}  then open http://127.0.0.1:5180`);
  process.exit(0);
}
const onlyVoice = failed.every((r) => r.name === "Kokoro");
console.log(
  onlyVoice
    ? `\nAlmost there: everything but Kokoro works, so Hobbs will use the browser's voice. You can still run ${bold("npm run local")}.`
    : `\n${failed.length} thing${failed.length > 1 ? "s" : ""} to fix (see "How to fix" above), then run ${bold("npm run setup")} again.`,
);
process.exit(onlyVoice ? 0 : 1);
