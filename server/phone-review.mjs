// Scorecards on your phone: a second, read-only server, off until you switch it on in the app.
//
// The app's own server stays on 127.0.0.1, because it can use your AI plan, run code and change
// files. This one listens on your computer's address on the local network, and all it can do is show
// scorecards from the disk backup: no AI, no running code, no audio, no writing. A phone has to enter
// the code shown on this computer first, and too many wrong codes switch it off.

import { randomBytes, randomInt } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const COOKIE = "solve_out_loud_phone";
const MAX_WRONG_CODES = 5;
const TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };
const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

/** This computer's address on the local network, e.g. 192.168.1.20. Wi-Fi and Ethernet come before VPNs and the like. */
export function localAddress(interfaces = os.networkInterfaces()) {
  const found = Object.entries(interfaces).flatMap(([name, list]) =>
    (list ?? []).filter((a) => a.family === "IPv4" && !a.internal).map((a) => ({ name, address: a.address })),
  );
  const homeNetwork = found.filter((a) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address));
  return (homeNetwork.find((a) => /^(en|eth|wl|Wi-?Fi|Ethernet)/i.test(a.name)) ?? homeNetwork[0])?.address;
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

/** The latest scorecard of each interview in the backup folder, newest first. */
export async function readScorecards(dir) {
  const sessions = path.join(dir, "sessions");
  const folders = existsSync(sessions) ? await readdir(sessions, { withFileTypes: true }) : [];
  const cards = await Promise.all(
    folders.filter((f) => f.isDirectory()).map(async ({ name: id }) => {
      const recordings = path.join(sessions, id, "recordings");
      const files = existsSync(recordings) ? await readdir(recordings) : [];
      const scored = await Promise.all(
        files.filter((f) => f.endsWith(".judge.json")).map(async (f) => ({
          report: await readJson(path.join(recordings, f)),
          session: await readJson(path.join(recordings, f.replace(/\.judge\.json$/, ".session.json"))),
        })),
      );
      const latest = scored
        .filter(({ report, session }) => session && typeof report?.overallScore === "number")
        .sort((a, b) => String(b.session.startedAt).localeCompare(String(a.session.startedAt)))[0];
      if (!latest) return null;
      const { report, session } = latest;
      const [meta, chat] = await Promise.all(["meta.json", "chat.json"].map((f) => readJson(path.join(sessions, id, f))));
      return {
        id,
        title: chat?.interviewQuestion?.trim() || meta?.name || session.canvasName,
        kind: ["coding", "low-level-design", "leadership"].includes(meta?.kind) ? meta.kind : "system-design",
        date: session.endedAt,
        durationMs: session.durationMs,
        question: session.question,
        report,
      };
    }),
  );
  return cards.filter(Boolean).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function readShort(req) {
  return new Promise((resolve, reject) => {
    let text = "";
    req.on("data", (d) => {
      text += d;
      if (text.length > 200) {
        reject(new Error("Too long"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(text));
    req.on("error", reject);
  });
}

let current = null; // { server, code, token, wrong, url, dir }

export function phoneReviewState() {
  return current ? { on: true, url: current.url, code: current.code } : { on: false };
}

export function stopPhoneReview() {
  current?.server.close();
  current?.server.closeAllConnections();
  current = null;
}

/** Switch it on for the scorecards in `dir`. `dist` is the built app, for the page and its scripts. */
export async function startPhoneReview({ dir, dist, port, address = localAddress() }) {
  stopPhoneReview();
  if (!address) throw Object.assign(new Error("This computer isn't on a local network. Join your Wi-Fi and try again."), { status: 409 });
  const share = { dir, code: String(randomInt(1_000_000)).padStart(6, "0"), token: randomBytes(24).toString("hex"), wrong: 0 };

  share.server = http.createServer(async (req, res) => {
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { ...HEADERS, "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    const file = (full, type) => {
      if (!existsSync(full)) return send(404, { error: "Not found" });
      res.writeHead(200, { ...HEADERS, "Content-Type": type });
      createReadStream(full).pipe(res);
    };
    try {
      // The address has to be this one, so a website can't point its own name here.
      if (`http://${req.headers.host}` !== share.url) return send(403, { error: "Forbidden" });
      const { pathname } = new URL(req.url, share.url);

      if (req.method === "POST" && pathname === "/api/unlock") {
        const code = await readShort(req);
        if (current !== share || share.wrong >= MAX_WRONG_CODES) return send(403, { error: "Switched off" });
        if (code !== share.code) {
          share.wrong++;
          send(403, { error: "Wrong code" });
          if (share.wrong >= MAX_WRONG_CODES) {
            console.warn("[phone] too many wrong codes, so scorecards on your phone are switched off");
            res.on("finish", stopPhoneReview);
          }
          return undefined;
        }
        return send(200, { ok: true }, { "Set-Cookie": `${COOKIE}=${share.token}; HttpOnly; SameSite=Strict; Path=/` });
      }
      if (req.method !== "GET") return send(405, { error: "Method not allowed" });

      // The page itself holds nothing personal; it asks for the code before it can load any scorecard.
      if (pathname === "/") return file(path.join(dist, "scorecards.html"), "text/html; charset=utf-8");
      const asset = pathname.match(/^\/assets\/([A-Za-z0-9_-][A-Za-z0-9._-]*)$/);
      if (asset) return file(path.join(dist, "assets", asset[1]), TYPES[path.extname(asset[1])] ?? "application/octet-stream");

      if (pathname === "/api/scorecards") {
        const cookies = (req.headers.cookie ?? "").split(/;\s*/);
        if (!cookies.includes(`${COOKIE}=${share.token}`)) return send(401, { error: "Enter the code first" });
        return send(200, await readScorecards(share.dir));
      }
      return send(404, { error: "Not found" });
    } catch (err) {
      console.error(`[phone] ${err.message}`);
      return res.headersSent ? res.end() : send(400, { error: "Bad request" });
    }
  });

  await new Promise((resolve, reject) => {
    share.server.once("error", reject);
    share.server.listen(port, address, resolve);
  });
  share.url = `http://${address}:${share.server.address().port}`;
  current = share;
  return phoneReviewState();
}
