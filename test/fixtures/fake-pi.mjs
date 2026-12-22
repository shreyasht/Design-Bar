#!/usr/bin/env node
// Stands in for the Pi CLI (or any custom command) in tests.
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log("pi 0.0.0 (fake)");
  process.exit(0);
}
const stdin = readFileSync(0, "utf8");
const get = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : "");
const system = get("--system-prompt") ? readFileSync(get("--system-prompt"), "utf8") : "";
const reply = `pi model=${get("--model") || "none"} system=${system.slice(0, 10)} stdin=${stdin.length} last=${args.at(-1).slice(0, 6)}`;
if (get("--out")) {
  writeFileSync(get("--out"), reply);
  console.log("noise");
} else {
  console.log(reply);
}
