<p align="center">
  <img src="./media/icon.png" width="112" alt="" />
</p>

<h1 align="center">Design Bar</h1>

<p align="center">
  <strong>Practice system design and coding interviews out loud with an AI interviewer, graded at EM, Senior EM and Principal level.<br/>Runs on your own Claude Code, no API key needed.</strong>
</p>

<p align="center">
  <a href="https://github.com/shreyasht/Design-Bar/actions/workflows/ci.yml"><img src="https://github.com/shreyasht/Design-Bar/actions/workflows/ci.yml/badge.svg?branch=main" alt="Tests" /></a>
  <a href="https://github.com/shreyasht/Design-Bar/actions/workflows/codeql.yml"><img src="https://github.com/shreyasht/Design-Bar/actions/workflows/codeql.yml/badge.svg?branch=main" alt="Security scan" /></a>
  <a href="https://github.com/shreyasht/Design-Bar/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
</p>

---

<!-- Demo: replace docs/media/demo.gif with a short screen recording (see docs/RECORDING_A_DEMO.md). -->
<p align="center"><em>A short demo GIF goes here: see <a href="docs/RECORDING_A_DEMO.md">how to record one</a>.</em></p>

Design Bar runs on your own computer, in your browser. You draw on an
[Excalidraw](https://excalidraw.com) canvas and talk through your design; **Hobbs**, the interviewer,
listens, answers clarifying questions, pushes back on your choices, drops a curveball halfway through
and keeps an eye on the clock. When you stop, a judge scores the session against the level you're
interviewing for (Senior, Staff, Principal, Engineering Manager or Senior EM), gives a hire verdict, and
tells you what went well, what went wrong and how to improve.

There are two kinds of interview: **system design**, on the canvas, and **coding**, where you solve a
problem in Java in a real editor and run it against tests while Hobbs follows along.

It uses **[Claude Code](https://code.claude.com)** as its AI, signed in with **your own Claude plan**,
plus **Whisper** for transcription and **Kokoro** for a natural voice, both running locally. No API keys.

> Design Bar is built on **[SystemDesign.ai](https://github.com/ccd97/SystemDesign.ai)** (MIT), which
> created the Excalidraw recorder, the question generator, the chat interviewer and the original judge.
> Thank you to its author. See [LICENSE](LICENSE).

## What it does

- **A realistic interviewer.** Hobbs stays in character, never hands you the design, asks follow-ups,
  pushes back on trade-offs, and gives small, graduated hints only when you're stuck.
- **Hands-free voice.** Turn on hands-free mode and just talk: your mic stays open, a two-second pause
  ends your turn (trailing off on "um" or "and" keeps him listening), and Hobbs answers in a natural
  voice. He prepares his reply while you pause, and starts over if you go on. Talk over him and he stops. Say "let me think" and he gives you quiet time, checking in once after two minutes; stay silent
  after a question and he asks it once more in other words. All three timings are in Settings. A pill on the canvas shows listening, thinking, speaking
  or muted. Push-to-talk and typing still work.
- **He watches your canvas.** Hobbs reads your diagram as you draw (which box connects to which), so
  his questions fit it. If the drawing contradicts what you said, or you change direction without saying
  why, he asks about it, without hinting at what's missing. At most four times an interview, never while
  you're talking or thinking, and you can turn it off in Settings.
- **Coding interviews.** Pick one of 14 problems written for Design Bar, or paste your own question and
  the AI sets up starter code and tests for it. Talk it through with Hobbs as you would with a person:
  clarify the question, explain your approach, write it, test it, say what it costs. He sees your code
  and your test runs, asks about what you're doing, and never points at a bug or names the trick.
  Running tests can be switched off, for companies that don't allow it. Your code is judged with
  [its own rubric](src/features/judge/model/codingRubric.ts), from the finished code, how it came about,
  every test run and what you said. Scores for the two kinds are kept apart.
- **An interview clock.** 45 minutes by default, with pacing nudges near the end and up to two
  45-minute extensions (which the judge notices).
- **A curveball.** Halfway through, Hobbs changes something that matters: 10x traffic, a region outage,
  a new compliance rule, a cost cut. In a coding interview it's a follow-up, once your solution works.
- **Judging you can check.** The judge reads everything you said and drew, and scores 12 or more areas
  against a [written rubric](src/features/judge/model/rubric.ts) for your target level, where 3 means
  "meets the bar". Every score comes with quotes and the time you said them, and the app checks that each
  quote is really in the recording. It judges three times and takes the middle score, so one odd run
  can't swing it.
- **Feedback you can use.** What went well, what went wrong, what to do instead and what you could have
  said, with the three most useful fixes first. Each comes with free articles on that topic from a
  hand-picked list ([system design](src/features/judge/model/reading-list.json),
  [AI agents](src/features/judge/model/agent-reading-list.json),
  [coding](src/features/judge/model/coding-reading-list.json)), and you see how your answer compares
  with what a strong one covers.
- **Classic questions or fresh ones.** Start in one click on a well-known question (URL shortener, rate
  limiter, chat app, news feed, ride hailing, payments and more), or have a new one written for you.
- **Problems about building AI agents.** Eight of them, in a group of their own on the home page: a support
  agent, a coding agent, a research agent, an inbox agent, an on-call agent, a data analyst, a phone booking
  agent and a platform for running agents. Pick the "AI Agents" domain to have a new one written. Hobbs asks
  what matters for agents, such as what the agent may do, what ends a run, how you'd know it works and what
  happens when a page it reads tries to steer it. The judge adds two areas for that and scores the others as usual.
- **Your choice of AI.** Claude Code by default, or Pi, or any command-line AI tool, with separate
  models for the interviewer and the judge.
- **A home dashboard.** Every interview, named after its question, with status, score, verdict, your
  overall score over time, and each area's scores with the weakest first. Click a finished interview for its
  full scorecard, with the question and your answer one click further.
- **Scorecards on your phone.** Switch it on from the home page and read them on a phone on the same Wi-Fi.
  It's off by default, read-only, and needs a code shown on your computer.
- **Nothing gets lost.** Sessions save continuously: after a refresh or crash you can resume where you
  stopped, and the browser's Back button asks before it leaves a running interview. Everything is also mirrored
  as plain files to `~/DesignBar`, and can be restored from there.
- **Optional scorecards in git.** After each session, a Markdown scorecard can be committed and pushed
  to a notes repo of yours, using your own git.

## Requirements

- An AI command-line tool you're signed in to with your own account. **Claude Code** is the default
  (a Claude subscription, `claude` signed in); **Pi** and other tools work too (see below).
- Node.js 20+, Python 3.10 to 3.13, and Git. macOS and Linux are tested most; Windows works.
- A microphone (Chrome, Edge or Firefox).
- To run your code in coding interviews: a Java JDK, version 11 or newer (`brew install openjdk` on a
  Mac, or [Adoptium](https://adoptium.net)). Without it everything else still works.

## Get started

```bash
git clone <this repository's URL> design-bar
cd design-bar
npm run setup   # installs everything, downloads the Whisper and Kokoro models, checks your AI tool
npm run local   # builds the app and starts it at http://127.0.0.1:5180
```

`npm run setup` needs no admin rights: everything goes into this folder and your user cache. If
something's missing it tells you what and how to fix it, and you can run it again any time, such as
after pulling an update. Full
instructions, options and troubleshooting are in **[LOCAL_SETUP.md](LOCAL_SETUP.md)**.

## Privacy and usage

- **Your audio and transcripts stay on your computer.** Your voice is transcribed by Whisper on your
  machine, Hobbs's voice is made by Kokoro on your machine, and your canvases, recordings, chats and
  scores are kept in your browser's storage and in `~/DesignBar`. Design Bar has no server of its own,
  no account and no analytics.
- **Only prompts go out, through your own AI tool.** The interviewer, question generator and judge send
  text prompts to the tool you chose (Claude Code by default), which sends them to its provider under
  your account. Those prompts hold the interviewer's instructions, the question, what you said (as
  text), the chat so far, your drawing as text (its labels and what connects to what) or your code and
  its test results and, for the judge, the session's timing and a picture of the final canvas. The picture goes only through Claude
  Code; Pi and custom commands get the text alone. Audio is never sent.
- **Your code runs on your computer.** Tests run with your own Java, through the local server, only when
  you press Run. Each run has limits on time, memory and output and can't see your environment variables.
  On a Mac it's also cut off from the network and your home folder. On Linux and Windows it isn't, so
  only run code you'd run in a terminal. The details are in
  [Running your code](docs/ARCHITECTURE.md#running-your-code), and `"allowCodeRunning": false` in
  `design-bar.config.json` turns it off for good.
- **You run it on your own plan, under that tool's terms.** Design Bar only starts the tool's normal
  command; it never reads, copies or stores your login or tokens, and usage counts against your plan's
  limits. Judging one interview takes four calls to the judge's model: one to list what a strong answer
  covers, then three to score. It's meant for your own practice on your own computer: don't host it for
  others.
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
  S --> A["AI tool: Claude Code,<br/>Pi or custom command"]
  S --> W["Whisper (speech to text)"]
  S --> K["Kokoro (Hobbs's voice)"]
  S --> D[("~/DesignBar backup")]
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

Claude Code is the default. You can switch to **[Pi](https://github.com/badlogic/pi-mono)** or any other
command-line AI tool, and pick the models for the interviewer and the judge. The tool and its command
are set only in `design-bar.config.json` on your computer, never from the browser. The one thing the
page can have run is the Java code in a coding interview, and the server takes that only from the app
itself, not from other websites.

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
npm test              # app and bridge tests (no models or network needed)
npm run coverage      # the same, with a coverage report in coverage/
npm run test:python   # tests for the Whisper and Kokoro helpers
npm run build:web     # plain web build
npm run build         # Electron build
```

Open work is listed in **[TODO.md](TODO.md)**. Every push runs the tests with coverage, CodeQL, a dependency audit (npm and pip) and a secret scan on
GitHub Actions. Contributions are welcome: see **[CONTRIBUTING.md](CONTRIBUTING.md)**, the
[code of conduct](CODE_OF_CONDUCT.md) and [how to report a security issue](SECURITY.md).

## License

MIT. Original work copyright (c) 2026 SystemDesign.ai; changes and additions copyright (c) 2026 Shreyash.
See [LICENSE](LICENSE).
