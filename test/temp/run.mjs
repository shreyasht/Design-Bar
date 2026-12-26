// Temporary: counts how often a refresh gets the app stuck, in the real browsers.
// node test/temp/run.mjs min|app <mode or kind,...> [total] [started] [audio]
import { execSync, spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const [, , what, list, total = "60", started = "0", audio = "0"] = process.argv;
const navs = (process.env.NAV ?? "script").split(",");
const BROWSER = process.env.BROWSER ?? "safari", DRIVER = process.env.DRIVER === "1";
const SECONDS = Number(process.env.LIMIT ?? 420);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => { try { return execSync(c, { stdio: "pipe" }).toString().trim(); } catch (e) { return String(e.stderr ?? e); } };
let heard;
const page = readFileSync("test/temp/min.html");
const away = "<title>away</title><p>Somewhere else<script>setTimeout(() => { const to = new URLSearchParams(location.search).get('to'); if (to === 'back') history.back(); else location.href = to; }, 150)</script>";
http.createServer((req, res) => {
  if (req.method !== "POST") return res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end(req.url.startsWith("/away") ? away : page);
  let b = ""; req.on("data", (d) => (b += d)).on("end", () => { res.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end(); heard?.(JSON.parse(b)); });
}).listen(7100, "127.0.0.1");
let port = 5200, server, wd, child, session;
const startServer = () => {
  const home = mkdtempSync(path.join(os.tmpdir(), "h-"));
  port++; // A new address is a browser that has never seen the app.
  server?.kill();
  server = spawn("node", ["server/local-ai-server.mjs"], { stdio: "ignore", env: { ...process.env, PORT: String(port), HOME: home, CLAUDE_BIN: path.resolve("test/fixtures/fake-claude.mjs") } });
};
async function openPage(url) {
  if (DRIVER) {
    wd ??= spawn("safaridriver", ["-p", "7200"], { stdio: "ignore" }); for (let i = 0; i < 60; i++) { if (await fetch("http://127.0.0.1:7200/status").catch(() => 0)) break; await wait(500); }
    const call = async (u, b) => (await (await fetch("http://127.0.0.1:7200" + u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).json()).value;
    if (session) await fetch("http://127.0.0.1:7200/session/" + session, { method: "DELETE" }).catch(() => {});
    const made = (await call("/session", { capabilities: { alwaysMatch: { browserName: "safari" } } }));
    session = made.sessionId; if (!session) console.log("no session", JSON.stringify(made));
    return call(`/session/${session}/url`, { url });
  }
  if (BROWSER === "safari") return console.log(sh(`open -a Safari '${url}'`));
  child?.kill(); child = spawn(process.env.CHROME ?? "google-chrome", ["--no-first-run", "--no-sandbox", "--headless=new", "--autoplay-policy=no-user-gesture-required", "--window-size=1300,900", `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), "c-"))}`, url], { stdio: "ignore" });
}
/** The browser itself refreshes or opens an address, as you would. */
async function go(nav, url) {
  if (nav === "wdrefresh" || nav === "wdurl") return void fetch(`http://127.0.0.1:7200/session/${session}/${nav === "wdurl" ? "url" : "refresh"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(nav === "wdurl" ? { url } : {}) }).catch(() => {});
  if (nav === "address") return sh(`osascript -e 'tell application "Safari" to set URL of document 1 to "${url}"'`);
  if (nav === "key") { const out = sh(`osascript -e 'tell application "System Events" to tell process "Safari" to keystroke "r" using command down'`); if (out) console.log(out); }
}
async function restart() {
  if (BROWSER !== "safari" || DRIVER) return;
  sh("pkill -x Safari"); sh("pkill -f com.apple.WebKit"); await wait(2500);
}
if (what === "app") {
  copyFileSync("test/temp/drive.mjs", "dist/assets/drive.js");
  const html = readFileSync("dist/index.html", "utf8");
  if (!html.includes("drive.js")) writeFileSync("dist/index.html", html.replace('<script type="module"', '<script src="/assets/drive.js"></script><script type="module"'));
}
for (const nav of navs) for (const name of list.split(",")) {
  let stuck = 0, lost = 0, refreshes = 0, errors = 0;
  const end = Date.now() + SECONDS * 1000;
  let attempt = 0;
  while (refreshes < +total && Date.now() < end && attempt++ < 12) {
    await restart();
    let last = 0;
    const said = new Promise((ok) => {
      let timer; const again = () => { clearTimeout(timer); timer = setTimeout(() => { if (process.platform === 'darwin') sh(`screencapture -x shot-${name}-${nav}-${Date.now()}.png`); ok({ silent: true }); }, 45000); }; again();
      heard = (m) => { again(); last = m.n ?? last; if (m.lost) { lost++; console.log("  lost", JSON.stringify(m)); } else if (m.note) console.log("  ", JSON.stringify(m)); else if (m.go) void go(m.go, m.url); else { clearTimeout(timer); ok(m); } };
    });
    const left = +total - refreshes;
    if (what === "min") await openPage(`http://127.0.0.1:${7100}/?mode=${name}&total=${left}&nav=${nav}&rep=http://127.0.0.1:7100/${attempt}`);
    else { startServer(); await wait(1500); await openPage(`http://127.0.0.1:${port}/?kind=${name}&total=${left}&started=${started}&audio=${audio}&nav=${nav}&rep=http://127.0.0.1:7100/`); }
    const m = await said;
    refreshes += last || 0;
    if (m.stuck) stuck++; else if (m.hung) errors++;
    if (m.error || m.silent) errors++;
    console.log(`  ${name}:`, JSON.stringify(m).slice(0, 700));
    if (errors > 1) { if (process.platform === "darwin") sh(`screencapture -x shot-${name}.png`); break; }
  }
  console.log(`RESULT ${what} ${name} nav=${nav} started=${started} audio=${audio}: ${stuck} stuck, ${lost} lost, ${errors} errors, ${refreshes} refreshes`);
}
server?.kill(); wd?.kill(); child?.kill();
process.exit(0);
