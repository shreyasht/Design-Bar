// What's different about starting and stopping programs on Windows. Node built-ins only.

import { spawn } from "node:child_process";

const IS_WIN = process.platform === "win32";

/** Puts quotes around an argument that cmd.exe would otherwise split up or read as its own syntax. */
export function quoteForWindows(a) {
  return a === "" ? '""' : /[\s"&|<>^()]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a;
}

/**
 * The command, arguments and `shell` option for spawn. Tools installed with npm are .cmd
 * files on Windows, which only start through a shell, and Node hands a shell the arguments
 * as they are, without quotes. The arguments here are our own flags and paths, never prompts.
 */
export function forSpawn(cmd, args, isWin = IS_WIN) {
  return isWin ? { cmd: quoteForWindows(cmd), args: args.map(quoteForWindows), shell: true } : { cmd, args, shell: false };
}

/** Stops a program. On Windows that includes what it started: killing the shell alone leaves the tool running. */
export function stopProgram(child) {
  if (!IS_WIN || !child.pid) {
    child.kill();
    return;
  }
  spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => child.kill());
}
