<p align="center">
  <img src="./media/icon.png" width="112" alt="" />
</p>

<h1 align="center">Solve Out Loud</h1>

<p align="center">
  <strong>Practice system design and coding interviews out loud with an AI interviewer, graded at EM, Senior EM and Principal level.<br/>Runs on your own Claude Code or Codex, no API key needed.</strong>
</p>

<p align="center">
  <a href="https://github.com/shreyasht/Solve-Out-Loud/actions/workflows/ci.yml"><img src="https://github.com/shreyasht/Solve-Out-Loud/actions/workflows/ci.yml/badge.svg?branch=main" alt="Tests" /></a>
  <a href="https://github.com/shreyasht/Solve-Out-Loud/actions/workflows/codeql.yml"><img src="https://github.com/shreyasht/Solve-Out-Loud/actions/workflows/codeql.yml/badge.svg?branch=main" alt="Security scan" /></a>
  <a href="https://github.com/shreyasht/Solve-Out-Loud/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
</p>

---

<!-- Demo: replace docs/media/demo.gif with a short screen recording (see docs/RECORDING_A_DEMO.md). -->
<p align="center"><em>A short demo GIF goes here: see <a href="docs/RECORDING_A_DEMO.md">how to record one</a>.</em></p>

Solve Out Loud is a mock interviewer that runs in your browser, on your own computer. You draw a design or
write code while talking it through with **Hobbs**, an AI interviewer who listens, asks follow-ups and
pushes back. At the end you get a score, a hire verdict and what to fix first.

## Quick start with Claude Code

You need a paid Claude plan (Pro, Max or Team, for example; the free plan doesn't include Claude Code) and
Chrome, Edge or Firefox. On ChatGPT instead? See [Quick start with Codex](#quick-start-with-codex).

**1. Install [Claude Code](https://code.claude.com/docs/en/quickstart).** Open a terminal and paste:

```bash
# Mac or Linux
curl -fsSL https://claude.ai/install.sh | bash
```

```powershell
# Windows (PowerShell)
irm https://claude.ai/install.ps1 | iex
```

**2. Let it set up Solve Out Loud.** Open a new terminal, type `claude`
([not found?](https://code.claude.com/docs/en/troubleshoot-install#command-not-found-claude-after-installation)),
sign in when it asks, then paste this:

```text
Clone https://github.com/shreyasht/Solve-Out-Loud into a folder called solve-out-loud in my home folder, then follow its LOCAL_SETUP.md to set it up on this computer. If something is missing, like Node.js or Python, ask me before you install it. Keep going until "npm run local:check" says everything is ready, but don't start the app: I'll do that myself.
```

Claude Code asks before it runs commands. The voice models are about 500 MB, so the download can take a while.

**3. Start it.** When Claude Code says it's ready, type `/exit`, then run:

```bash
cd ~/solve-out-loud
npm run local
```

(On Windows, if PowerShell says that running scripts is disabled, type `npm.cmd` instead of `npm`.)

Open **http://127.0.0.1:5180**, allow the microphone and pick a question. Next time, just run those two
commands again.

## Quick start with Codex

You need a ChatGPT plan that includes Codex in the terminal (Plus, Pro or Business, for example) and Chrome, Edge or Firefox.

**1. Install [Codex](https://learn.chatgpt.com/docs/codex/cli).** Open a terminal and paste:

```bash
# Mac or Linux
curl -fsSL https://chatgpt.com/codex/install.sh | sh
```

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"
```

**2. Let it set up Solve Out Loud.** Open a new terminal, type `codex`, choose **Sign in with ChatGPT**, then paste this:

```text
Clone https://github.com/shreyasht/Solve-Out-Loud into a folder called solve-out-loud in my home folder, then follow its LOCAL_SETUP.md to set it up on this computer with Codex. If something is missing, like Node.js or Python, ask me before you install it. Keep going until "npm run local:check" says everything is ready, but don't start the app: I'll do that myself.
```

Codex asks before it downloads anything or works outside its folder.

**3. Start it** as in step 3 above.

<details>
<summary><strong>Prefer to set it up yourself?</strong></summary>

With everything under [Requirements](#requirements) installed and Claude Code or Codex signed in:

```bash
git clone https://github.com/shreyasht/Solve-Out-Loud.git solve-out-loud
cd solve-out-loud
npm run setup   # installs everything, downloads the voice models, checks your AI tool (Codex: npm run setup:codex)
npm run local   # builds the app and starts it at http://127.0.0.1:5180
```

`npm run setup` needs no admin rights: everything goes into this folder and your user cache. If something's
missing, it tells you what and how to fix it.

</details>

After pulling an update, run `npm run setup` again. Options and troubleshooting are in
**[LOCAL_SETUP.md](LOCAL_SETUP.md)**.

## What it does

- **Two kinds of interview:** system design on an [Excalidraw](https://excalidraw.com) canvas, and coding
  in Java with tests you can run.
- **A realistic interviewer:** Hobbs talks with you hands-free, follows your drawing or code, throws in a
  curveball and gives small hints, never the answer.
- **Scores you can check:** graded for the level you're interviewing for, with quotes from what you said
  and free articles on what to improve.
- **Plenty to practice:** classic system design questions, AI agent problems and 14 coding problems, or
  bring your own.
- **Progress over time:** a dashboard of every interview, with your weakest areas first.
- **Private by default:** your voice stays on your computer, and no API keys are needed.

The full list is in **[docs/FEATURES.md](docs/FEATURES.md)**.

> Solve Out Loud is built on **[SystemDesign.ai](https://github.com/ccd97/SystemDesign.ai)** (MIT), which
> created the Excalidraw recorder, the question generator, the chat interviewer and the original judge.
> Thank you to its author. See [LICENSE](LICENSE).

## Requirements

- **Claude Code** (the default, with a paid Claude plan) or **Codex** 0.179 or newer (with a ChatGPT plan
  that includes it), signed in with your own account.
- Node.js 20+, Python 3.10 to 3.13, and Git. It runs on macOS, Linux and Windows,
  and has been used most on a Mac so far.
- A microphone (Chrome, Edge or Firefox).
- To run your code in coding interviews: a Java JDK, version 11 or newer (`brew install openjdk` on a
  Mac, or [Adoptium](https://adoptium.net)). Without it everything else still works.

## Privacy and usage

- **Your audio and transcripts stay on your computer.** Your voice is transcribed by Whisper on your
  machine, Hobbs's voice is made by Kokoro on your machine, and your canvases, recordings, chats and
  scores are kept in your browser's storage and in `~/SolveOutLoud`. Solve Out Loud has no server of its own,
  no account and no analytics.
- **Only prompts go out, through your own AI tool.** The interviewer, question generator and judge send
  text prompts to the tool you chose (Claude Code by default), which sends them to its provider under
  your account. Those prompts hold the interviewer's instructions, the question, what you said (as
  text), the chat so far, your drawing as text (its labels and what connects to what) or your code and
  its test results and, for the judge, the session's timing and a picture of the final canvas. Audio is
  never sent.
- **Your code runs on your computer.** Tests run with your own Java, through the local server, only when
  you press Run. Each run has limits on time, memory and output and can't see your environment variables.
  On a Mac it's also cut off from the network and your home folder. On Linux and Windows it isn't, so
  only run code you'd run in a terminal. The details are in
  [Running your code](docs/ARCHITECTURE.md#running-your-code), and `"allowCodeRunning": false` in
  `solve-out-loud.config.json` turns it off for good.
- **You run it on your own plan, under that tool's terms.** Solve Out Loud only starts the tool's normal
  command; it never reads, copies or stores your login or tokens, and usage counts against your plan's
  limits. Judging one interview takes four calls to the judge's model: one to list what a strong answer
  covers, then three to score. It's meant for your own practice on your own computer: don't host it for
  others. Both [Anthropic](https://code.claude.com/docs/en/legal-and-compliance) and
  [OpenAI](https://learn.chatgpt.com/docs/app-server) rule that out for sign-ins with a plan.
- **Optional scorecards go only where you point them.** If you turn them on, a Markdown scorecard is
  committed and pushed, with your own git, to the repo you chose. It holds the feedback, including short
  quotes of what you said, so pick a private repo if that matters. Nothing else is pushed anywhere.
- **What else the page loads.** The first setup downloads packages (npm, pip) and the Whisper and Kokoro
  models. In use, the page loads its fonts from Google Fonts and Excalidraw's drawing fonts from a public
  CDN; those requests carry no interview content.
- The separate web build (`npm run build:web`) is different: it sends prompts to OpenRouter and audio to
  Google Gemini with your own keys. Local mode, described above, is the default.

## How it works

```mermaid
flowchart LR
  B["Browser: canvas, Hobbs voice pill,<br/>dashboard, IndexedDB"] -- localhost --> S["Local bridge<br/>127.0.0.1 only"]
  S --> A["AI tool:<br/>Claude Code or Codex"]
  S --> W["Whisper (speech to text)"]
  S --> K["Kokoro (Hobbs's voice)"]
  S --> D[("~/SolveOutLoud backup")]
  S -. optional .-> R[("Your notes repo")]
  S --> J["Java (your code and its tests)"]
  A -. prompts only .-> P(("AI provider"))
```

The full picture, one interview turn step by step, a code map and the bridge's safety rails are in
**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

The app can still be built as a plain website that calls OpenRouter and Gemini with your own keys
(`npm run build:web`, see [docs/API_SETUP.md](docs/API_SETUP.md)), or as the original Electron desktop app
(`npm run build`).

## Choose your AI tool and models

Claude Code is the default. To switch, stop the app and run one of these, then start it again:

```bash
npm run setup:codex
npm run setup:claude
```

That checks the tool and saves the choice as `"ai": { "backend": "codex" }` in `solve-out-loud.config.json` on your
computer. It can't be changed from the browser. The one thing the page can have run is the Java code in a
coding interview, and the server takes that only from the app itself, not from other websites.

**Models.** In Settings → AI models, set the **Interviewer model** (talks with you and writes questions;
a fast model keeps replies quick) and the **Judge model** (scores the session). Leave them empty for the
defaults. You can also set them in the config file, as `"interviewerModel"` and `"judgeModel"` in `"ai"`.

| | Interviewer | Judge | Other names you can use |
|---|---|---|---|
| Claude Code | `sonnet` | `opus` | `haiku`, or a full model name |
| Codex | `sol` | `astra` | `terra`, `luna`, or a full model name |

Each short name means the newest model of that kind. If your ChatGPT plan has no model of that kind, Codex's own default is used.

**What's the same.** With both, Hobbs's reply is streamed, talking over him stops it, the judge sees a picture
of your drawing, and what was read once is reused to save your plan. Your own settings, instructions, tools and
MCP servers for Claude Code or Codex stay out of the interview.

`npm run local:check` tells you which tool and models are in use, and the server prints them on start.

## Personal settings

Most things are in the app's Settings: target level, interview length, curveballs, interviewer name and
voice, hands-free pause, backup folder and scorecard repo. To keep personal defaults out of git, copy
`solve-out-loud.config.example.json` to `solve-out-loud.config.json` (ignored by git) and edit it.

## Development

```bash
npm run dev:local     # Vite with hot reload; run `npm run local:server` alongside it
npm test              # app and bridge tests (no models or network needed)
npm run coverage      # the same, with a coverage report in coverage/
npm run test:python   # tests for the Whisper and Kokoro helpers
npm run build:web     # plain web build
npm run build         # Electron build
```

Open work is listed in **[TODO.md](TODO.md)**. Every push runs the tests with coverage, the setup and app on Windows, CodeQL, a dependency audit (npm and pip) and a secret scan on
GitHub Actions. Contributions are welcome: see **[CONTRIBUTING.md](CONTRIBUTING.md)**, the
[code of conduct](CODE_OF_CONDUCT.md) and [how to report a security issue](SECURITY.md).

## License

MIT. Original work copyright (c) 2026 SystemDesign.ai; changes and additions copyright (c) 2026 Shreyash.
See [LICENSE](LICENSE).
