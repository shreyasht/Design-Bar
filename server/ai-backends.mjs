// Which AI command-line tool answers the interviewer and judge prompts, signed in with
// your own plan. Both stay ready between turns and stream their replies.
//
// - "claude" (default): Claude Code, the unmodified `claude` CLI (see local-ai-server.mjs).
// - "codex": OpenAI's Codex, the unmodified `codex` CLI (see codex.mjs).
//
// It's set only in solve-out-loud.config.json on your computer, never from the browser.
// The app never reads or stores either tool's login: it only runs the command.

import { CONFIG_NAME } from "./config-file.mjs";

/** Model names: letters, digits and . _ - / : @ [ ], not starting with "-". */
export function isSafeModel(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._\-/:@[\]]{0,119}$/.test(value);
}

// Both tools take a family name for the newest model of its kind. The AI partner in low-level
// design always gets the smallest family there is, and never a bigger one: no setting changes it.
const BACKENDS = {
  claude: { label: "Claude Code", defaults: { interviewer: "sonnet", judge: "opus", partner: "haiku" }, notItsModels: /^(gpt|sol|astra|terra|luna)\b/i },
  codex: { label: "Codex", defaults: { interviewer: "sol", judge: "astra", partner: "luna" }, notItsModels: /^(claude|sonnet|opus|haiku|fable)\b/i },
};

/**
 * Work out the backend from solve-out-loud.config.json's "ai" block and the
 * environment. Throws a plain-English error if the config is unusable.
 */
export function resolveBackend(config = {}, env = {}) {
  const ai = config && typeof config.ai === "object" && config.ai ? config.ai : {};
  const name = String(env.SOLVE_OUT_LOUD_BACKEND || env.DESIGN_BAR_BACKEND || ai.backend || "claude").toLowerCase();
  if (name === "pi" || name === "custom") {
    throw new Error(
      `Solve Out Loud no longer supports ${name === "pi" ? "Pi" : "custom commands"}. In ${CONFIG_NAME}, set "backend" to "claude" (Claude Code) or "codex" (Codex), and take out model names meant for the old tool, there and in Settings.`,
    );
  }
  if (!Object.hasOwn(BACKENDS, name)) {
    throw new Error(`Unknown AI backend "${name}" in ${CONFIG_NAME}. Use "claude" or "codex".`);
  }
  const { label, defaults: own, notItsModels } = BACKENDS[name];
  const defaults = { ...own };
  if (env.CLAUDE_MODEL && name === "claude") {
    defaults.interviewer = env.CLAUDE_FAST_MODEL || env.CLAUDE_MODEL;
    defaults.judge = env.CLAUDE_MODEL;
  }
  for (const role of ["interviewer", "judge"]) {
    const configured = ai[`${role}Model`];
    if (configured !== undefined && configured !== "") {
      if (!isSafeModel(configured)) throw new Error(`"ai.${role}Model" in ${CONFIG_NAME} isn't a valid model name.`);
      if (!notItsModels.test(configured)) defaults[role] = configured;
    }
  }
  return { name, label, defaults };
}

/**
 * The instructions and the conversation, as one prompt.
 *
 * `parts` is the same prompt in pieces: the conversation, one piece a message, and `rest`,
 * which changes every time (the clock, the canvas). Next turn's prompt starts with the same
 * instructions and pieces, word for word, so the AI can reuse them instead of reading them again.
 */
export function buildPrompt(messages) {
  const [first, ...others] = messages;
  const system = first?.role === "system" ? first.content : "";
  const rest = (system ? others : messages).filter((m) => m.role === "system").map((m) => m.content);
  const turns = messages.filter((m) => m.role !== "system");
  if (!rest.length && turns.length === 1 && turns[0].role === "user") {
    return { system, prompt: turns[0].content };
  }
  const parts = [
    "Here is the conversation so far:",
    ...turns.map((m) => `${m.role === "assistant" ? "Assistant" : "User"}: ${m.content}`),
  ];
  if (!rest.length) rest.push("Write only the assistant's next reply to the last user message, with no label in front.");
  return { system, prompt: [...parts, ...rest].join("\n\n"), parts, rest: rest.join("\n\n") };
}

/**
 * Pick the model for a request: the app's setting, else the backend's default for the role.
 * A name still set for the other tool ("sonnet" after a switch to Codex) doesn't count.
 */
export function modelFor(backend, role, requested) {
  if (role === "partner") return backend.defaults.partner;
  if (isSafeModel(requested) && !BACKENDS[backend.name].notItsModels.test(requested)) return requested;
  return backend.defaults[role === "judge" ? "judge" : "interviewer"];
}
