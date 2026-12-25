# Local setup: Solve Out Loud with Claude Code or Codex, Whisper and Kokoro (no API keys)

This file is written for Claude Code or Codex (and for you) to follow on your own computer.
It sets up Solve Out Loud to run **locally in your browser**, with:

- **Claude Code** (signed in with your own Claude plan) or **Codex** (signed in with your own ChatGPT
  plan) as the AI for the interviewer chat, question generator and judge, and
- **Whisper** (open source, runs on your computer) for voice transcription, and
- **Kokoro** (open source, runs on your computer) for a natural interviewer voice.

No OpenRouter or Gemini keys are needed. Everything runs on `127.0.0.1`.

> **Claude Code or Codex: how to use this file.** Work through "Setup" in order, run each check, and fix
> problems before moving on. Don't change the rules in "Terms rule" below. When everything
> passes, tell the user to start the app with `npm run local` in their own terminal, and the address
> (or start it yourself if they asked you to). Ask before installing anything from step 1.
> `npm run setup` downloads for longer than a normal command may run, so run it in the background and
> wait for it to finish.
>
> **Codex:** set it up for Codex, so run `npm run setup:codex` where this file says `npm run setup`. The setup
> and `npm run local:check` need the internet and Codex's own sign-in, so ask to run them outside your sandbox.

---

## One command to start (after setup)

```bash
npm run local
```

Then open **http://127.0.0.1:5180** in Chrome, Edge or Firefox and allow the microphone.

---

## Terms rule (read first)

- The app must only **start the unmodified `claude` or `codex` program** (`claude -p`, `codex app-server`)
  and read its answer.
- Never read, copy, export or reuse the login, OAuth token, session token or keychain entries of Claude Code
  or Codex, and never put them in this app, a config file or an environment variable.
- This setup is for **your own personal use** on your own computer, with **your own Claude or ChatGPT plan**.
  Don't host it for other people or expose the server to a network.

Why: Anthropic allows signing in to the unmodified Claude Code program with your own Claude plan,
and that usage counts against your plan's normal limits. It does not allow taking the plan's
login tokens and using them in another app. See
https://code.claude.com/docs/en/legal-and-compliance (section "Authentication and credential use").
For Codex, OpenAI's docs say that local and open-source apps built on `codex app-server` can keep using its
sign-in, though it recommends its newer "Sign in with ChatGPT" for apps, and that commercial or hosted
services never may: https://learn.chatgpt.com/docs/app-server (section "Auth endpoints").

---

## What's in the repo

| Path | What it does |
|---|---|
| `server/local-ai-server.mjs` | Local server (Node built-ins only). Serves the built app from `dist/`, and handles `/api/chat` (asks Claude Code or Codex), `/api/transcribe` (runs Whisper) and `/api/health`. Listens on `127.0.0.1:5180` only. |
| `server/codex.mjs` | Talks to Codex (`codex app-server`), if that's your AI tool. |
| `server/transcribe.py` | Transcribes one audio file with [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and prints JSON segments. |
| `src/shared/lib/ai/localMode.ts` | `LOCAL_AI` flag and the browser-side calls to `/api/chat` and `/api/transcribe`. |
| `.env.claude` | Sets `VITE_LOCAL_AI=1` when building with `--mode claude`. |
| `src/shared/lib/storage/browserStorage.ts` | Stores canvases, recordings, audio, judge reports and settings in the browser (IndexedDB). |

When `LOCAL_AI` is on:
- `chatCompletion()` (`src/shared/lib/ai/chatCompletion.ts`) sends `{ model, messages, temperature?, maxTokens? }`
  to `POST /api/chat` and gets back `{ content }`. Used by the judge, question generator and chatbot.
- `transcribeAudio()` (`src/shared/lib/gemini/geminiClient.ts`) sends the recorded audio blob to
  `POST /api/transcribe` (body = raw audio, `Content-Type` = the blob's type) and gets back
  `{ segments: [{ startMs, endMs, text }] }`. Used for session transcripts and chatbot voice input.
- Chatbot voice input records first and transcribes when you stop (no live streaming).
- The Settings page hides the API key fields. Settings → AI picks the
  models; left empty, the interviewer uses Sonnet and the judge uses Opus (with Codex: Sol and Astra).

How the server calls Claude Code (in an empty temp folder, all tools off, prompt on stdin):

```bash
claude -p --output-format json --tools "" --max-turns 1 --no-session-persistence \
  --strict-mcp-config --system-prompt-file <temp file with the system messages>
```

It returns the JSON's `result` text. A multi-turn chat is sent as one transcript.

With Codex, the server starts `codex app-server` once and keeps it running, in an empty temp folder. Each
interview is a thread that isn't saved in your Codex history and has no tools, files or personal settings.

---

## Setup

### 1. Prerequisites

| Need | Check | Install |
|---|---|---|
| Node.js 20 or newer | `node -v` | https://nodejs.org (LTS) |
| Python 3.10 to 3.13 | `python3 --version` (Windows: `py -3.12 --version`) | https://www.python.org/downloads/ |
| Git | `git --version` | https://git-scm.com |
| Claude Code, or | `claude --version` | https://code.claude.com/docs/en/setup |
| Codex 0.179 or newer | `codex --version` | https://learn.chatgpt.com/docs/codex/cli (update with `codex update`) |
| Java JDK 11 or newer (optional) | `javac -version` | Only to run your code in coding and low-level design interviews. Mac: `brew install openjdk` (nothing to link, the app finds it). Others: https://adoptium.net |

### 2. Get the code

```bash
git clone https://github.com/shreyasht/Solve-Out-Loud.git solve-out-loud
cd solve-out-loud
```

### 3. Sign in to Claude Code or Codex with your own plan

If Claude Code or Codex is doing this setup for you, you're already signed in: go to step 4.

For Codex, run `codex`, choose **Sign in with ChatGPT**, then type `/exit`. For Claude Code:

```bash
claude
```

Follow the sign-in in your browser (choose your Claude account), then type `/exit`.
Check it answers from a script:

```bash
claude -p "Reply with the word ready"
```

Expected: `ready`. If you have `ANTHROPIC_API_KEY` set in your environment, Claude Code may use
that key (and bill it) instead of your plan: unset it if you want plan usage.

### 4. Install everything

```bash
npm run setup          # with Claude Code
npm run setup:codex    # with Codex
```

This installs the app's packages, Whisper and Kokoro, downloads both voice models (about 500 MB), checks
your AI tool and Java, and tells you in plain words how to fix anything that's missing. You can run it
again any time. When it says "All set", go to step 5.

On Windows, if PowerShell says that running scripts is disabled, type `npm.cmd` instead of `npm`, here and in
every command below.

**By hand instead.** You only need this if `npm run setup` doesn't work for you. First the app's packages,
without the ~100 MB Electron download, which local mode doesn't need:

```bash
# macOS / Linux
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
# Windows PowerShell
$env:ELECTRON_SKIP_BINARY_DOWNLOAD=1; npm ci
```

Then Whisper (faster-whisper) and Kokoro (kokoro-onnx).

Use a virtual environment named `.venv-whisper` in the repo folder; the server finds it
automatically, so nothing else needs setting. Kokoro needs Python 3.10 to 3.13.

macOS / Linux:

```bash
python3 -m venv .venv-whisper
.venv-whisper/bin/pip install --upgrade pip faster-whisper kokoro-onnx "av==16.0.1"
```

Windows (PowerShell):

```powershell
python -m venv .venv-whisper
.venv-whisper\Scripts\pip install --upgrade pip faster-whisper kokoro-onnx "av==16.0.1"
```

faster-whisper decodes webm/ogg/wav audio by itself (it bundles the decoder), so ffmpeg isn't needed.
The first transcription downloads the Whisper model (about 150 MB for `base`) and caches it.
Kokoro downloads its model (about 355 MB) the first time, into `~/.cache/solve-out-loud/kokoro`;
`npm run local:check` does that download for you. It bundles its own espeak, so nothing else to install.
If Kokoro isn't available, the app falls back to the browser's built-in voice.

Optional settings:

| Variable | Default | Meaning |
|---|---|---|
| `WHISPER_PYTHON` | `.venv-whisper` if present, else `python3` | Python used for Whisper and Kokoro |
| `KOKORO_MODEL` | `fp32` | `int8` (114 MB) or `fp16` (164 MB) for a smaller, faster voice model |
| `KOKORO_VOICE` | `bm_george` | Default voice for Hobbs (British male); also set in Settings |
| `FEEDBACK_REPO` | from your config | Repo that `local:check` tests pushing to |
| `KOKORO_DIR` | `~/.cache/solve-out-loud/kokoro` | Where the Kokoro model is stored |
| `WHISPER_MODEL` | `base` | `tiny`, `base`, `small`, `medium`, `large-v3` (bigger = more accurate, slower). `base.en`/`small.en` for English only. |
| `WHISPER_LANGUAGE` | detect | e.g. `en` |
| `WHISPER_DEVICE` | `auto` | `cpu` or `cuda` (NVIDIA GPU) |
| `SOLVE_OUT_LOUD_BACKEND` | `claude` | `claude` or `codex` (overrides `"ai"."backend"` in `solve-out-loud.config.json`; see README "Choose your AI tool and models") |
| `CLAUDE_MODEL` | `sonnet` interviewer, `opus` judge | One Claude model for both; Settings → AI is the easier place to choose |
| `CLAUDE_BIN` | `claude` | Full path to the `claude` program if it isn't on your PATH |
| `CODEX_BIN` | `codex` | Full path to the `codex` program if it isn't on your PATH |
| `PORT` | `5180` | Port for the local server |
| `PHONE_PORT` | `PORT` + 1 | Port for scorecards on your phone, when that's switched on |
| `SOLVE_OUT_LOUD_JAVA_HOME` | found by itself | Folder of the JDK that runs your code in coding interviews |

`.venv-whisper/` is local to your machine; don't commit it (add it to `.gitignore` if needed).

### 5. Backups and scorecards (optional)

- **Disk backup (on by default):** every canvas, chat, recording (with audio) and judge report is
  copied as plain files to `~/SolveOutLoud` (change it in Settings). Deleted items move to
  `~/SolveOutLoud/_deleted`, never removed. The audio of all but your five newest recordings is kept only
  in this folder, so the browser stays small: don't delete it. On a fresh browser, the home page restores
  everything from that folder automatically, and Settings → Saved interviews → **Restore** does it on demand.
- **Used this app when it was called Design Bar?** Nothing to do. `~/DesignBar`, `design-bar.config.json`
  and the downloaded voice model stay in use. To move over, stop the app and rename them to
  `~/SolveOutLoud` and `solve-out-loud.config.json`.
- **Scorecards to a git repo (off by default):** after each session the judge scores it (even a
  session stopped early, marked "Not completed" with the score so far), and a Markdown scorecard is
  written to a folder in a local git clone you choose, committed (that file only) and pushed with your
  own git. Resuming and finishing a session updates the same file. Nothing is ever force-pushed; if a
  push fails, the file stays committed locally and the server retries every few minutes.

To turn scorecards on, set the repo and folder in Settings, or put your personal defaults in
`solve-out-loud.config.json` in this folder (it's in `.gitignore`, so it never gets committed):

```bash
cp solve-out-loud.config.example.json solve-out-loud.config.json
# then edit feedbackRepoPath / feedbackFolder to taste
```

What you change in the app's Settings wins over this file.

Use whatever git sign-in you already use (SSH key or credential helper); the app stores no tokens.
To turn off running code from coding interviews for good, add `"allowCodeRunning": false` to that file
(at the top level, next to `"settings"`).

When a repo is configured, `npm run local:check` runs `git push --dry-run` there to confirm pushing works.

### 6. Check the setup

```bash
npm run local:check
```

Expected: `"ai"`, `"whisper"`, `"voice"`, `"backup"` and `"feedbackRepo"` all `"ok": true`, and
`Claude Code and Whisper are ready. Kokoro voice is ready.` (or `Codex and Whisper ...`). `"codeRunning"` says which Java was found; if
none was, coding interviews still work without running tests. The first run downloads the Kokoro model
(about 355 MB), so it can take a few minutes.

### 7. Start the app

```bash
npm run local
```

This type-checks, builds the web app in local mode into `dist/`, and starts the server.
Open **http://127.0.0.1:5180**.

For development with hot reload instead: run `npm run local:server` in one terminal (after one
`npm run local` build, or it will say the app isn't built) and `npm run dev:local` in another, then
open http://127.0.0.1:5173 (Vite forwards `/api` to the server).

---

## Acceptance checks

1. `npm run local:check` reports both ready.
2. `npm run local` prints `running at http://127.0.0.1:5180`.
3. In the app: create a canvas. Settings → AI shows your AI tool and no key fields.
4. Generate a question: a system design question appears (the server log shows `[chat] answered`).
5. Chatbot: type a message and get a reply. Use voice input: speak, stop, and your words appear.
6. Start a recording, draw and talk for 30 seconds, stop. The transcript appears
   (server log shows `[transcribe] N segments`), and the judge report appears.
7. Reload the page: the canvas and recording are still there (stored in the browser).
8. Home → Coding → pick a problem: the editor opens beside the question. Press **Run tests** on the starter
   code: with Java installed, results appear under the editor.
9. From another device on your network, `http://<your-ip>:5180` does **not** load
   (the server only listens on 127.0.0.1).
10. Settings → Saved interviews → Read them on your phone → **Set up** → Switch on: a phone on the same Wi-Fi shows your scorecards after you
    enter the code. If your computer's firewall asks whether `node` may accept connections, allow it.

## Troubleshooting

- **`Could not start "claude"`** or **`"codex"`**: it isn't on PATH. Set `CLAUDE_BIN` or `CODEX_BIN` to its
  full path (`which claude` / `where claude`).
- **Claude Code reported an error / not logged in**: run `claude` and sign in again.
  If it mentions usage limits, you've reached your plan's limit; wait for it to reset.
- **Codex isn't signed in, or is too old**: run `codex` and sign in, or `codex update`, then start the app again.
- **`no longer supports Pi` (or custom commands)**: run `npm run setup:claude` or `npm run setup:codex`.
- **`faster-whisper is not installed`** or no Kokoro voice: make sure the packages are installed in `.venv-whisper` in the repo folder (step 4), or set `WHISPER_PYTHON` to the Python that has them.
- **Transcription is slow**: use `WHISPER_MODEL=tiny` or `base.en`, or a GPU with `WHISPER_DEVICE=cuda`.
- **Microphone blocked**: use `http://127.0.0.1:5180` or `http://localhost:5180` exactly (browsers
  allow the mic only on localhost or https), and allow it in the site settings.
- **"Java isn't installed"** though it is: the app needs a JDK (with `javac`), not only a runtime. If it's
  somewhere unusual, start the app with `SOLVE_OUT_LOUD_JAVA_HOME` set to its folder, then press Check again.
- **403 from the server**: open the app at `127.0.0.1:5180` or `localhost:5180`; other addresses are refused on purpose.

## Notes

- Data lives in the browser's storage for `127.0.0.1:5180`. Clearing site data deletes it,
  but not the backup folder.
  Use a recording's Download button to keep a copy (a JSON file you can share for rating).
- The desktop (Electron) build and the plain web build (`npm run build:web`, keys in Settings)
  still work as before; local mode only changes the build made with `--mode claude`.
