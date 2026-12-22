<p align="center">
  <img src="./media/icon.png" width="112" alt="" />
</p>

<h1 align="center">Design Bar</h1>

<p align="center">
  <strong>Practice system design interviews out loud with an AI interviewer, graded at EM, Senior EM and Principal level.<br/>Runs on your own Claude Code, no API key needed.</strong>
</p>

---

Design Bar runs on your own computer, in your browser. You draw on an
[Excalidraw](https://excalidraw.com) canvas and talk through your design; **Jarvis**, the interviewer,
listens, answers clarifying questions, pushes back on your choices, drops a curveball halfway through
and keeps an eye on the clock. When you stop, a judge scores the session against the level you're
interviewing for (Senior, Staff, Principal, Engineering Manager or Senior EM) and gives a hire verdict.

It uses **[Claude Code](https://code.claude.com)** as its AI, signed in with **your own Claude plan**,
plus **Whisper** for transcription and **Kokoro** for a natural voice, both running locally. No API keys.

> Design Bar is built on **[SystemDesign.ai](https://github.com/ccd97/SystemDesign.ai)** (MIT), which
> created the Excalidraw recorder, the question generator, the chat interviewer and the original judge.
> Thank you to its author. See [LICENSE](LICENSE).

## What it does

- **A realistic interviewer.** Jarvis stays in character, never hands you the design, asks follow-ups,
  pushes back on trade-offs, and gives small, graduated hints only when you're stuck.
- **Hands-free voice.** Turn on hands-free mode and just talk: your mic stays open, a pause sends your
  words, and Jarvis answers in a natural voice. A pill on the canvas shows listening, thinking, speaking
  or muted. Push-to-talk and typing still work.
- **An interview clock.** 45 minutes by default, with pacing nudges near the end and up to two
  45-minute extensions (which the judge notices).
- **A curveball.** Halfway through, Jarvis changes something that matters: 10x traffic, a region outage,
  a new compliance rule, a cost cut.
- **Level-calibrated judging.** Scores where 3 means "meets the bar" for your target level, extra areas
  that matter at senior levels (reliability and operations, cost and security, leading through
  ambiguity, delivery and org judgment or technical strategy, pacing, handling the curveball), and a
  hire verdict.
- **A home dashboard.** Every interview, named after its question, with status, score, verdict and a
  scores-over-time chart.
- **Nothing gets lost.** Sessions save continuously: after a refresh or crash you can resume where you
  stopped. Everything is also mirrored as plain files to `~/DesignBar`, and can be restored from there.
- **Optional scorecards in git.** After each session, a Markdown scorecard can be committed and pushed
  to a notes repo of yours, using your own git.

## Requirements

- A **Claude subscription** and **Claude Code** installed and signed in (`claude` in a terminal).
  Design Bar only runs the unmodified `claude` program for you; it never reads, copies or stores your
  Claude login or tokens. Use it with your own plan, for your own practice. Usage counts against your
  plan's normal limits.
- Node.js 20+, Python 3.10 to 3.13, and Git.
- A microphone (Chrome, Edge or Firefox).

## Get started

```bash
git clone <this repository's URL> design-bar
cd design-bar
npm ci

python3 -m venv .venv-whisper
.venv-whisper/bin/pip install --upgrade pip faster-whisper kokoro-onnx "av==16.0.1"

npm run local:check   # checks Claude Code, Whisper and Kokoro (downloads the voice model once, ~355 MB)
npm run local         # builds the app and opens the server at http://127.0.0.1:5180
```

Full instructions (Windows too, options, troubleshooting) are in **[LOCAL_SETUP.md](LOCAL_SETUP.md)**.
Everything listens on `127.0.0.1` only.

## How it works

| Part | Where it runs |
|---|---|
| Canvas, recorder, dashboard | Your browser (React + Excalidraw); data in the browser's storage |
| Interviewer, question generator, judge | `claude -p` (Claude Code, your plan), started by a small local server (`server/local-ai-server.mjs`) |
| Transcription | Whisper on your computer (`faster-whisper`) |
| Voice | Kokoro on your computer (`kokoro-onnx`), or the browser's voice as a fallback |
| Backups | Plain files in `~/DesignBar` |

The app can still be built as a plain website that calls OpenRouter and Gemini with your own keys
(`npm run build:web`, see [docs/API_SETUP.md](docs/API_SETUP.md)), or as the original Electron desktop app
(`npm run build`).

## Choose your AI tool and models

Claude Code is the default. You can switch to **[Pi](https://github.com/badlogic/pi-mono)** or any other
command-line AI tool, and pick the models for the interviewer and the judge. The tool and its command
are set only in `design-bar.config.json` on your computer (never from the browser), so a web page can't
make the server run anything.

**Models.** In Settings → AI models, set the **Interviewer model** (talks with you and writes questions;
a fast model keeps replies quick) and the **Judge model** (scores the session). Leave them empty for the
tool's default: Sonnet and Opus for Claude Code. If your plan doesn't include a model, put one it does,
like `haiku`. You can also set defaults in the config file:

```json
{ "ai": { "interviewerModel": "sonnet", "judgeModel": "opus" } }
```

**Pi.** Install and sign in to Pi, then:

```json
{ "ai": { "backend": "pi", "interviewerModel": "anthropic/claude-sonnet-4-5", "judgeModel": "openai/gpt-5" } }
```

Design Bar runs `pi --print` with tools, sessions, context files, skills and extensions turned off. If
your Pi version doesn't know one of those flags, override them with `"pi": { "args": [...] }` (see
`server/ai-backends.mjs` for the defaults).

**Any other tool (custom command).** Describe how to run it once, without a shell:

```json
{
  "ai": {
    "backend": "custom",
    "custom": {
      "label": "Codex",
      "command": "codex",
      "args": ["exec", "--skip-git-repo-check", "--output-last-message", "{output_file}", "-"],
      "modelArgs": ["--model", "{model}"]
    }
  }
}
```

Placeholders you can use in `args`:

| Placeholder | Becomes |
|---|---|
| `{prompt}` | The prompt as an argument. Without it, the prompt goes to the tool on stdin (required on Windows). |
| `{system_file}` | A file holding the system prompt. Without it, the system prompt goes at the top of the prompt. |
| `{output_file}` | A file the tool writes its reply to. Without it, the tool's printed output is the reply. |
| `{model_args}` | Where `modelArgs` go (default: at the end). `modelArgs` are left out when no model is set. |

Another example, for a tool that takes the prompt as an argument (macOS and Linux):
`"command": "opencode", "args": ["run", "{prompt}"], "modelArgs": ["--model", "{model}"]`.
Check your tool's own docs for its non-interactive flags. The command runs in an empty temporary
folder with your normal login for that tool; Design Bar doesn't read or store any tool's credentials.
Only Claude Code is kept warm and streamed; other tools answer once the whole reply is ready.

`npm run local:check` tells you which tool and models are in use, and the server prints them on start.

## Personal settings

Most things are in the app's Settings: target level, interview length, curveballs, interviewer name and
voice, hands-free pause, backup folder and scorecard repo. To keep personal defaults out of git, copy
`design-bar.config.example.json` to `design-bar.config.json` (ignored by git) and edit it.

## Development

```bash
npm run dev:local     # Vite with hot reload; run `npm run local:server` alongside it
npm run build:web     # plain web build
npm run build         # Electron build
```

See [CLAUDE.md](CLAUDE.md) for the code layout and conventions.

## License

MIT. Original work copyright (c) 2026 SystemDesign.ai; changes and additions copyright (c) 2026 Shreyash.
See [LICENSE](LICENSE).
