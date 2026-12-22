#!/usr/bin/env node
// Prints Vitest's coverage summary as a Markdown table (for the GitHub Actions job summary).
import { readFileSync } from "node:fs";

const file = process.argv[2] || "coverage/coverage-summary.json";
const { total } = JSON.parse(readFileSync(file, "utf8"));
const rows = ["lines", "statements", "functions", "branches"].map(
  (k) => `| ${k[0].toUpperCase()}${k.slice(1)} | ${total[k].pct}% | ${total[k].covered} / ${total[k].total} |`,
);
console.log(["### App and bridge test coverage", "", "| | Covered | Count |", "|---|---|---|", ...rows].join("\n"));
