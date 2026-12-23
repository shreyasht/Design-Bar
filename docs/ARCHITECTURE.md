# How Design Bar works

Design Bar is a web app that runs in your browser and talks to a small server on your own computer.
That server runs the AI tool, Whisper and Kokoro for it. Nothing listens beyond `127.0.0.1`.

```mermaid
flowchart LR
  subgraph Browser["Your browser (http://127.0.0.1:5180)"]
    Canvas["Excalidraw canvas<br/>+ recorder"]
    Pill["Jarvis voice pill<br/>(hands-free mic, VAD)"]
    Home["Home dashboard<br/>(sessions, scores, sample questions)"]
    IDB[("IndexedDB<br/>canvases, chats, recordings,<br/>drafts, settings")]
    Canvas --- IDB
    Pill --- IDB
    Home --- IDB
  end

  subgraph Bridge["Local bridge: server/local-ai-server.mjs (127.0.0.1 only)"]
    Chat["/api/chat<br/>interviewer, questions, judge"]
    STT["/api/transcribe"]
    TTS["/api/tts"]
    Backup["/api/backup/*"]
    Feedback["/api/feedback"]
  end

  subgraph AI["AI tool (your own sign-in)"]
    Claude["Claude Code<br/>claude -p (default, kept warm, streamed)"]
    Pi["Pi<br/>pi --print"]
    Custom["Custom command<br/>(set in design-bar.config.json)"]
  end

  Whisper["faster-whisper<br/>server/transcribe.py"]
  Kokoro["Kokoro<br/>server/tts.py"]
  Disk[("~/DesignBar<br/>plain-file backup")]
  Repo[("Your notes repo<br/>(optional scorecards)")]
  Cloud(("The AI provider<br/>your tool talks to"))

  Browser -- "prompts, audio, text (localhost)" --> Bridge
  Chat --> Claude
  Chat --> Pi
  Chat --> Custom
  Claude -. "prompts only" .-> Cloud
  Pi -. "prompts only" .-> Cloud
  Custom -. "prompts only" .-> Cloud
  STT --> Whisper
  TTS --> Kokoro
  Backup --> Disk
  Feedback -- "git commit + push (your git)" --> Repo
```

The same picture in plain text:

```
 Browser (127.0.0.1:5180)                    Local bridge (127.0.0.1 only)            On your computer
 ┌──────────────────────────────┐            ┌──────────────────────────┐
 │ Excalidraw canvas + recorder │            │ /api/chat ───────────────┼──► Claude Code / Pi / custom CLI ──► AI provider
 │ Jarvis voice pill (mic, VAD) │──localhost─│ /api/transcribe ─────────┼──► faster-whisper (transcribe.py)     (prompts only)
 │ Home dashboard               │            │ /api/tts ────────────────┼──► Kokoro (tts.py)
 │ IndexedDB (all your data)    │            │ /api/backup/* ───────────┼──► ~/DesignBar (plain files)
 └──────────────────────────────┘            │ /api/feedback ───────────┼──► git commit + push to your notes repo (optional)
                                             └──────────────────────────┘
```

## One interview turn, hands-free

1. The mic stays open. A small voice-activity detector in the browser notices when you stop talking
   (2 s of quiet by default; an answer that ends on "um", "and" or "so" waits a few seconds more) and sends that stretch of audio, as a WAV, to `/api/transcribe`.
2. Whisper, already loaded in a long-running worker, transcribes it with a fast setting for short turns.
3. Your words, the question, the chat so far, what's on the canvas (as text) and the interviewer's
   instructions go to `/api/chat`.
4. With Claude Code, the bridge hands them to a `claude -p` process it started ahead of time, and
   streams the reply back as it's written. Other tools answer once the reply is complete.
5. As each sentence arrives, the browser asks `/api/tts` for audio, and Kokoro speaks it. Jarvis
   starts talking after the first sentence.
6. Everything is saved to IndexedDB as it happens and mirrored to `~/DesignBar`, so a refresh or crash
   loses nothing.

## How Jarvis follows the canvas

`src/shared/lib/canvas/sceneGraph.ts` reads the Excalidraw scene as a graph: named boxes, which arrow
goes from where to where, and the notes around them. Every reply Jarvis writes includes that text, which
adds no extra calls.

He can also speak up on his own (`src/features/chatbot/lib/canvasNudge.ts`). During a recording, once the
diagram has changed and then stayed still for 15 seconds, the interviewer's model gets one short prompt:
the conversation, the canvas, and what changed since his last look. It answers "quiet" or one neutral
question. The limits: nothing in the first 4 or last 5 minutes, at least 3 minutes between looks and 6
between nudges, and 4 nudges in all. A nudge that names a technology or part you haven't mentioned is
thrown away, because that would be a hint. One that finds no quiet moment within 45 seconds, or that the
conversation has overtaken, is dropped too; he never talks over you or into your thinking time.

## When you stop

The judge prompt (the whole session: drawing events, what you said, the chat, the
clock, the level you're aiming for) goes through `/api/chat` with the judge's model, with a picture of the canvas as a backup to its text
form, and the result
is saved with the recording. If scorecards are on, a Markdown file is committed and pushed to your
notes repo with your own git.

## Code map

| Path | What's there |
|---|---|
| `src/pages/` | Home dashboard and the editor (canvas, toolbar, chat panel, voice pill) |
| `src/processes/` | Hooks that tie features together: recording, chat and hands-free mode, canvas |
| `src/features/` | Judge, chat interviewer, question generator and sample questions, settings, recorder |
| `src/shared/lib/ai/` | `localMode.ts`: the browser side of `/api/chat` and `/api/transcribe` |
| `src/shared/lib/audio/` | Mic capture, voice-activity detection, Kokoro and browser speech, WAV encoding |
| `src/shared/lib/storage/` | IndexedDB storage, crash-safe drafts, disk backup and restore |
| `server/local-ai-server.mjs` | The bridge (Node built-ins only): routes, origin and path checks, workers |
| `server/ai-backends.mjs` | Which AI tool runs and how its command line is built |
| `server/transcribe.py`, `server/tts.py` | Whisper and Kokoro workers |
| `scripts/setup.mjs` | `npm run setup` |
| `test/` | Vitest (app and bridge) and pytest (Python helpers), with stand-in programs in `test/fixtures` |

## Safety rails in the bridge

- Listens on `127.0.0.1` only, and refuses requests whose `Host` or `Origin` isn't the app itself.
- The AI tool's command comes only from `design-bar.config.json` on disk, never from the browser.
  Model names from the browser are checked against a strict pattern before they reach a command line.
- Commands run without a shell (except Windows, where the prompt must go through stdin), in an empty
  temporary folder, with tools turned off where the tool allows it.
- Backup and scorecard folders must be inside your home folder; file paths are plain segments only.
- Scorecard pushes commit only their own file and never force-push.
- The app never reads, copies or stores any tool's login or tokens.
