// Which AI command-line tool answers the interviewer and judge prompts.
//
// - "claude" (default): Claude Code, the unmodified `claude` CLI, signed in with
//   your own plan. Kept ready between turns and streamed (see local-ai-server.mjs).
// - "pi": the Pi coding agent CLI (`pi --print`), with tools, sessions, context
//   files, skills and extensions turned off.
// - "custom": any CLI that takes a prompt and prints a reply, described in
//   design-bar.config.json. It's set only in that file on your computer, never
//   from the browser, so a web page can't make the server run a command.
//
// The app never reads or stores any tool's login: it only runs the command.

/** Model names: letters, digits and . _ - / : @ [ ], not starting with "-". */
export function isSafeModel(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._\-/:@[\]]{0,119}$/.test(value);
}

/** Flags for Pi (pi-coding-agent). Override with "pi": { "args": [...] } if your version differs. */
export const PI_PRESET = {
  label: "Pi",
  command: "pi",
  args: [
    "--print",
    "--no-tools",
    "--no-session",
    "--no-context-files",
    "--no-skills",
    "--no-extensions",
    "--no-prompt-templates",
    "--system-prompt",
    "{system_file}",
    "{model_args}",
    "Follow your instructions and write the reply asked for above.",
  ],
  modelArgs: ["--model", "{model}"],
};

const ROLE_DEFAULTS = {
  claude: { interviewer: "sonnet", judge: "opus" },
  pi: { interviewer: "", judge: "" },
  custom: { interviewer: "", judge: "" },
};

/**
 * Work out the backend from design-bar.config.json's "ai" block and the
 * environment. Throws a plain-English error if the config is unusable.
 */
export function resolveBackend(config = {}, env = {}) {
  const ai = config && typeof config.ai === "object" && config.ai ? config.ai : {};
  const name = String(env.DESIGN_BAR_BACKEND || ai.backend || "claude").toLowerCase();
  if (!["claude", "pi", "custom"].includes(name)) {
    throw new Error(`Unknown AI backend "${name}" in design-bar.config.json. Use "claude", "pi" or "custom".`);
  }
  const defaults = { ...ROLE_DEFAULTS[name] };
  if (env.CLAUDE_MODEL && name === "claude") {
    defaults.interviewer = env.CLAUDE_FAST_MODEL || env.CLAUDE_MODEL;
    defaults.judge = env.CLAUDE_MODEL;
  }
  for (const role of ["interviewer", "judge"]) {
    const configured = ai[`${role}Model`];
    if (configured !== undefined && configured !== "") {
      if (!isSafeModel(configured)) throw new Error(`"ai.${role}Model" in design-bar.config.json isn't a valid model name.`);
      defaults[role] = configured;
    }
  }
  if (name === "claude") return { name, label: "Claude Code", defaults, spec: null };

  const base = name === "pi" ? PI_PRESET : { label: "Custom command", command: "", args: [], modelArgs: [] };
  const override = ai[name] && typeof ai[name] === "object" ? ai[name] : {};
  const spec = {
    label: typeof override.label === "string" && override.label ? override.label : base.label,
    command: typeof override.command === "string" && override.command ? override.command : base.command,
    args: Array.isArray(override.args) ? override.args : base.args,
    modelArgs: Array.isArray(override.modelArgs) ? override.modelArgs : base.modelArgs,
  };
  if (!spec.command) {
    throw new Error('The custom backend needs "ai.custom.command" in design-bar.config.json (for example "codex").');
  }
  if (![...spec.args, ...spec.modelArgs].every((a) => typeof a === "string")) {
    throw new Error(`"ai.${name}.args" and "modelArgs" must be lists of strings.`);
  }
  return { name, label: spec.label, defaults, spec };
}

/**
 * The instructions and the conversation, as one prompt a CLI can take.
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
 * Build the command for a CLI backend. Placeholders in args:
 *   {model}        the model (only in modelArgs, which are left out when no model is set)
 *   {model_args}   on its own, marks where modelArgs go (default: at the end)
 *   {system_file}  a file holding the system prompt; without it, the system prompt is
 *                  put at the top of the prompt in an <instructions> block
 *   {prompt}       the prompt as an argument; without it, the prompt goes in on stdin
 *   {output_file}  a file the tool writes its reply to; without it, stdout is the reply
 */
export function buildCliInvocation(spec, { model = "", system = "", prompt = "", systemFile, outputFile, platform = process.platform }) {
  const all = [...spec.args, ...spec.modelArgs];
  const uses = (token) => all.some((a) => a.includes(token));
  const usesSystemFile = uses("{system_file}");
  const promptAsArg = uses("{prompt}");
  if (promptAsArg && platform === "win32") {
    // Windows runs these through a shell, where a prompt in an argument isn't safe.
    throw new Error("On Windows, the custom command must read the prompt from stdin (remove {prompt} from its args).");
  }
  const fullPrompt = !usesSystemFile && system ? `<instructions>\n${system}\n</instructions>\n\n${prompt}` : prompt;
  const fill = (a) =>
    a
      .replaceAll("{model}", model)
      .replaceAll("{system_file}", systemFile || "")
      .replaceAll("{output_file}", outputFile || "")
      .replaceAll("{prompt}", fullPrompt);
  const modelArgs = model ? spec.modelArgs.map(fill) : [];
  const args = spec.args.includes("{model_args}")
    ? spec.args.flatMap((a) => (a === "{model_args}" ? modelArgs : [fill(a)]))
    : [...spec.args.map(fill), ...modelArgs];
  return {
    command: spec.command,
    args,
    input: promptAsArg ? "" : fullPrompt,
    usesSystemFile,
    usesOutputFile: uses("{output_file}"),
  };
}

/** Pick the model for a request: the app's setting if valid, else the backend's default for the role. */
export function modelFor(backend, role, requested) {
  if (isSafeModel(requested)) return requested;
  return backend.defaults[role === "judge" ? "judge" : "interviewer"] || "";
}
