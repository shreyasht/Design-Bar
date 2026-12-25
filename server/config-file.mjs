// Where your personal settings live: solve-out-loud.config.json in the repo folder, kept out of git.
// The app used to be called Design Bar, so a file with that name still counts until there's a new one.

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function findConfigFile(root, env = {}) {
  const chosen = env.SOLVE_OUT_LOUD_CONFIG || env.DESIGN_BAR_CONFIG;
  if (chosen) return chosen;
  const file = path.join(root, "solve-out-loud.config.json");
  const old = path.join(root, "design-bar.config.json");
  return !existsSync(file) && existsSync(old) ? old : file;
}

export const CONFIG_FILE = findConfigFile(ROOT, process.env);
export const CONFIG_NAME = path.basename(CONFIG_FILE);
