// Compiles and runs the code you write in a coding interview, on this computer.
//
// Each run gets its own temporary folder, a clean environment (none of your
// variables, tokens or paths), limits on time, memory and output, and its whole
// process tree is stopped at the end. On macOS it also runs inside the system's
// sandbox: no network, no writing outside that folder, no reading your home folder
// and no starting other programs. Elsewhere there's no such wall, so the code can
// do what you can: see "Running your code" in docs/ARCHITECTURE.md.
//
// To add a language, give it an entry in LANGUAGES. Node built-ins only.

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JAVA_FILES = path.join(HERE, "java");
const HOME = os.homedir();
const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const exe = (name) => (IS_WIN ? `${name}.exe` : name);

export const LIMITS = {
  compileMs: 20_000,
  /** One test. Slow approaches on the large inputs run into this. */
  testMs: 3_000,
  /** All tests of a run together. */
  runMs: 20_000,
  memoryMb: 256,
  outputBytes: 4 * 1024 * 1024,
  codeChars: 200_000,
  tests: 60,
};
const MAX_SHOWN = 8_000;
const MIN_JAVA = 11;

// ---- finding Java ----

function javaHomes(env) {
  const homes = [env.SOLVE_OUT_LOUD_JAVA_HOME, env.DESIGN_BAR_JAVA_HOME, env.JAVA_HOME];
  if (IS_MAC) {
    const found = spawnSync("/usr/libexec/java_home", { encoding: "utf8", timeout: 10_000 });
    if (found.status === 0) homes.push(found.stdout.trim());
    // Homebrew's openjdk isn't linked into the system, so look where it lives.
    for (const opt of ["/opt/homebrew/opt", "/usr/local/opt"]) {
      if (!existsSync(opt)) continue;
      homes.push(...readdirSync(opt).filter((d) => d.startsWith("openjdk")).sort().map((d) => path.join(opt, d)));
    }
  }
  for (const dir of (env.PATH || "").split(path.delimiter)) {
    const javac = path.join(dir, exe("javac"));
    // macOS puts a stand-in there that only says Java is missing.
    if (dir && !(IS_MAC && dir === "/usr/bin") && existsSync(javac)) homes.push(path.resolve(realpathSync(javac), "..", ".."));
  }
  homes.push(path.join(HOME, ".sdkman", "candidates", "java", "current"));
  return homes.filter((h) => h && existsSync(path.join(h, "bin", exe("javac"))) && existsSync(path.join(h, "bin", exe("java"))));
}

/** The first usable JDK: { ok, home, version, detail }. */
export function findJava(env = process.env) {
  let tooOld;
  for (const found of javaHomes(env)) {
    const home = realpathSync(found);
    const r = spawnSync(path.join(home, "bin", exe("javac")), ["-version"], { encoding: "utf8", timeout: 30_000, env: cleanEnv(os.tmpdir()) });
    const version = `${r.stdout}${r.stderr}`.match(/javac (\d+)(?:\.(\d+))?[\w.+-]*/);
    if (!version) continue;
    const major = Number(version[1] === "1" ? version[2] : version[1]);
    const text = version[0].replace("javac ", "");
    if (major >= MIN_JAVA) return { ok: true, home, version: text, detail: `Java ${text}` };
    tooOld ??= text;
  }
  const fix = IS_MAC
    ? "Install it with `brew install openjdk`, or the installer from https://adoptium.net"
    : IS_WIN
      ? "Install it from https://adoptium.net"
      : "Install it with your package manager (e.g. `sudo apt install default-jdk`) or from https://adoptium.net";
  return {
    ok: false,
    detail: `${tooOld ? `Java ${tooOld} is too old` : "Java isn't installed"}, so your code can't be run. ${fix}, version ${MIN_JAVA} or newer (a JDK), then press Check again.`,
  };
}

// ---- keeping a run contained ----

/** Only what a program needs to start. Your own variables, which can hold keys, stay out. */
function cleanEnv(dir) {
  const env = { PATH: IS_WIN ? "" : "/usr/bin:/bin", HOME: dir, TMPDIR: dir, LANG: "C.UTF-8" };
  if (IS_WIN) Object.assign(env, { SystemRoot: process.env.SystemRoot, TEMP: dir, TMP: dir, USERPROFILE: dir });
  return env;
}

const quoted = (p) => `"${p.replace(/["\\]/g, "\\$&")}"`;

/** macOS sandbox rules: what's listed is all it can reach beyond plain reading of the system. */
function sandboxProfile(dir, javaHome) {
  return [
    "(version 1)",
    "(allow default)",
    "(deny network*)",
    "(deny appleevent-send)",
    "(deny process-exec*)",
    `(allow process-exec* (subpath ${quoted(javaHome)}))`,
    "(deny file-write*)",
    `(allow file-write* (subpath ${quoted(dir)}) (literal "/dev/null"))`,
    `(deny file-read-data (subpath ${quoted(realpathSync(HOME))}))`,
    `(allow file-read-data (subpath ${quoted(javaHome)}) (subpath ${quoted(dir)}))`,
  ].join("\n");
}

let sandboxWorks;
/** True on a Mac whose sandbox tool works. */
export function hasSandbox() {
  sandboxWorks ??=
    IS_MAC && spawnSync("/usr/bin/sandbox-exec", ["-p", "(version 1)(allow default)", "/usr/bin/true"], { timeout: 10_000 }).status === 0;
  return sandboxWorks;
}

const running = new Set();

/** Stops a program and everything it started. */
function killTree(child, tag) {
  if (IS_WIN) {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // already gone
  }
  if (process.platform !== "linux") return;
  // A program can leave its group (setsid); on Linux it's still found by the tag it inherited.
  for (const pid of readdirSync("/proc").filter((p) => /^\d+$/.test(p))) {
    try {
      if (readFileSync(`/proc/${pid}/environ`, "utf8").includes(tag)) process.kill(Number(pid), "SIGKILL");
    } catch {
      // another user's, or already gone
    }
  }
}

/** Runs one program inside the limits. Resolves to how it ended and what it printed. */
function contained(cmd, args, { dir, javaHome, input = "", timeoutMs, signal }) {
  return new Promise((resolve) => {
    const tag = `SOLVE_OUT_LOUD_RUN=${path.basename(dir)}`;
    const env = { ...cleanEnv(dir), SOLVE_OUT_LOUD_RUN: path.basename(dir) };
    let line = [cmd, ...args];
    if (hasSandbox()) line = ["/usr/bin/sandbox-exec", "-p", sandboxProfile(dir, javaHome), ...line];
    // No core dumps, and no single file over 32 MB.
    if (!IS_WIN) line = ["/bin/sh", "-c", 'ulimit -c 0; ulimit -f 65536; exec "$@"', "sh", ...line];
    const child = spawn(line[0], line.slice(1), { cwd: dir, env, windowsHide: true, detached: !IS_WIN });
    const out = { stdout: "", stderr: "" };
    let bytes = 0;
    let ended;
    const stop = (why) => {
      ended ??= why;
      killTree(child, tag);
    };
    const timer = setTimeout(() => stop("timeout"), timeoutMs);
    const onAbort = () => stop("stopped");
    signal?.addEventListener("abort", onAbort);
    const entry = { stop: onAbort };
    running.add(entry);
    for (const name of ["stdout", "stderr"]) {
      child[name].setEncoding("utf8");
      child[name].on("data", (text) => {
        bytes += Buffer.byteLength(text);
        if (bytes > LIMITS.outputBytes) stop("output-limit");
        else out[name] += text;
      });
    }
    child.stdin.on("error", () => undefined); // it may exit without reading everything
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      running.delete(entry);
      resolve({ ended: ended ?? "exit", code, ...out });
    };
    child.on("error", (err) => {
      out.stderr += err.message;
      finish(-1);
    });
    child.on("exit", (code) => {
      killTree(child, tag); // anything it left running
      setTimeout(() => finish(code), 1000); // in case something still holds the output open
    });
    child.on("close", finish);
    child.stdin.end(input);
    if (signal?.aborted) onAbort();
  });
}

/** Stops whatever is running now (when the server quits). */
export function stopRuns() {
  for (const r of running) r.stop();
}

// ---- languages ----

const JAVA_RUN_FLAGS = [
  `-Xmx${LIMITS.memoryMb}m`,
  "-XX:+UseSerialGC",
  "-XX:-UsePerfData",
  "-XX:+DisableAttachMechanism",
  "-Djava.awt.headless=true",
  "-Dfile.encoding=UTF-8",
  "-Dstdout.encoding=UTF-8",
  "-Dstderr.encoding=UTF-8",
];

const java = {
  find: findJava,
  async run({ dir, tool, code, call, tests, signal }) {
    const limits = { dir, javaHome: tool.home, signal };
    const flags = [...JAVA_RUN_FLAGS, `-Duser.home=${dir}`, `-Djava.io.tmpdir=${dir}`, "-cp", dir];
    // What's declared, going by the code without its comments.
    const declared = code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    // Java wants a public class in a file of the same name.
    const publicClass = declared.match(/^\s*public\s+(?:(?:final|abstract)\s+)*class\s+(\w+)/m)?.[1];
    const file = `${publicClass ?? "Solution"}.java`;
    const files = [file];
    await writeFile(path.join(dir, file), onePublicType(code, publicClass), "utf8");
    if (call) files.push("SolveOutLoudHarness.java");
    for (const node of ["ListNode", "TreeNode"]) {
      if (new RegExp(`\\b${node}\\b`).test(declared) && !new RegExp(`\\bclass\\s+${node}\\b`).test(declared)) files.push(`${node}.java`);
    }
    for (const f of files.slice(1)) await copyFile(path.join(JAVA_FILES, f), path.join(dir, f));

    const bin = (name) => path.join(tool.home, "bin", exe(name));
    const compiled = await contained(
      bin("javac"),
      ["-J-Xmx256m", "-J-XX:-UsePerfData", "-proc:none", "-Xlint:none", "-encoding", "UTF-8", "-d", dir, ...files],
      { ...limits, timeoutMs: LIMITS.compileMs },
    );
    if (compiled.ended !== "exit") return { status: compiled.ended, tests: [], printed: "" };
    if (compiled.code !== 0) {
      return { status: "compile-error", tests: [], printed: shown(`${compiled.stdout}${compiled.stderr}`, dir) };
    }

    if (!call) {
      // No tests to call it with: run the class that has a main method, like any small program.
      const upToMain = declared.slice(0, Math.max(0, declared.search(/static\s+void\s+main\s*\(/)));
      const main = [...upToMain.matchAll(/\bclass\s+(\w+)/g)].pop()?.[1];
      if (!main) return { status: "crashed", tests: [], printed: "Add a main method that calls your code, then run it again." };
      const r = await contained(bin("java"), [...flags, main], { ...limits, timeoutMs: LIMITS.runMs });
      const status = r.ended !== "exit" ? r.ended : r.code === 0 ? "ok" : "crashed";
      return { status, tests: [], printed: shown(`${r.stdout}${r.stderr}`, dir) };
    }

    const marker = `@${randomBytes(12).toString("hex")}@`;
    const r = await contained(
      bin("java"),
      [...flags, "SolveOutLoudHarness", marker, String(LIMITS.testMs)],
      { ...limits, timeoutMs: LIMITS.runMs, input: JSON.stringify({ ...call, tests }) },
    );
    const results = r.stdout
      .split("\n")
      .filter((l) => l.startsWith(marker))
      .flatMap((l) => {
        try {
          return [JSON.parse(l.slice(marker.length))];
        } catch {
          return []; // cut off half-way
        }
      });
    const timedOut = results.at(-1)?.status === "timeout";
    const status = r.ended !== "exit" ? r.ended : timedOut || results.length === tests.length ? "ok" : "crashed";
    return {
      status,
      tests: tests.map((_, i) => results[i] ?? { status: "not-run" }),
      printed: status === "crashed" ? shown(r.stderr, dir) || "Your code stopped the program before the tests finished." : "",
    };
  },
};

/**
 * Java takes one public type per file, and everything here is one file. In a design with many
 * classes, "public" is blanked out on the others, which changes nothing else: line and column stay right.
 */
function onePublicType(code, keep) {
  return code.replace(/^public(?=\s+(?:(?:final|abstract|sealed|non-sealed|strictfp)\s+)*(?:class|interface|enum|record)\s+(\w+))/gm, (word, name) =>
    name === keep ? word : " ".repeat(word.length),
  );
}

const LANGUAGES = { java };

/** Program output for the screen: without the temporary folder's name, and not endless. */
function shown(text, dir) {
  const clean = text.replaceAll(`${dir}${path.sep}`, "").trim();
  return clean.length > MAX_SHOWN ? `${clean.slice(0, MAX_SHOWN)}\n... (cut)` : clean;
}

// ---- one run ----

const bad = (message) => Object.assign(new Error(message), { status: 400 });
const NAME = /^[A-Za-z_]\w{0,60}$/;
let tools = {};
let busy = false;

/** What's needed to run each language, and whether it's there. `again` looks afresh, e.g. after installing Java. */
export function runInfo(again = false) {
  if (again) tools = {};
  for (const [name, language] of Object.entries(LANGUAGES)) {
    if (!tools[name]?.ok) tools[name] = language.find();
  }
  return {
    languages: Object.fromEntries(Object.entries(tools).map(([name, t]) => [name, { ok: t.ok, detail: t.detail }])),
    sandbox: hasSandbox(),
  };
}

/**
 * Runs code once. With `call` ({ method } or { className }) each test's input goes to that
 * method or class; without it, the code's own main method runs.
 */
export async function runCode({ language, code, call, tests = [] } = {}, { signal } = {}) {
  const lang = Object.hasOwn(LANGUAGES, language ?? "") ? LANGUAGES[language] : undefined;
  if (!lang) throw bad("This language can't be run here.");
  if (typeof code !== "string" || !code.trim() || code.length > LIMITS.codeChars) throw bad("There's no code to run, or it's too long.");
  let target;
  if (call) {
    target = call.className !== undefined ? { className: call.className } : { method: call.method };
    if (!NAME.test(String(Object.values(target)[0]))) throw bad("That isn't a method or class name.");
    if (!Array.isArray(tests) || !tests.length || tests.length > LIMITS.tests) throw bad(`Send 1 to ${LIMITS.tests} tests.`);
  }
  runInfo();
  const tool = tools[language];
  if (!tool.ok) throw Object.assign(new Error(tool.detail), { status: 503 });
  if (busy) throw Object.assign(new Error("Your last run is still going."), { status: 409 });
  busy = true;
  let dir;
  try {
    dir = realpathSync(await mkdtemp(path.join(os.tmpdir(), "solve-out-loud-run-")));
    const started = Date.now();
    const result = await lang.run({ dir, tool, code, call: target, tests, signal });
    return { ...result, ms: Date.now() - started };
  } finally {
    busy = false;
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
