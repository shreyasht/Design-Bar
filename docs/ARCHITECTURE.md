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

`src/features/judge/lib/runJudge.ts` turns the recording into a report:

1. **Read the interview** (`timeline.ts`). Everything said, typed, asked and drawn becomes one list of
   numbered lines on the interview clock, split into phases (requirements, estimates, high-level design,
   deep dive, wrap-up). Nothing said is cut. Moved and restyled boxes, repeated turns and the
   interviewer's own voice picked up by your mic are left out. The final diagram follows as text, with a
   picture as a backup (Claude Code only).
2. **Ask what a strong answer covers.** One call that sees only the question and the level, so the list
   can't be bent to fit what you did.
3. **Judge three times at once.** Each run scores every area against the written rubric for your level
   (`model/rubric.ts`), and backs each claim with a line number and a quote, or with words that would
   have come up if you'd covered something.
4. **Check every claim** (`evidence.ts`). This is plain code, not another AI: a quote must be in the
   recording, and "you never mentioned X" must be true. What fails is thrown out, and a score with
   nothing left to back it doesn't count. The report shows the recording's own words, not the judge's copy.
5. **Combine** (`combineRuns.ts`). The middle score wins, for each area and overall. The written feedback
   comes from the run closest to the combined scores, so it reads as one voice.
6. **Add the reading.** The judge only names topics. The links come from `model/reading-list.json`, so a
   report can't hold a made-up address.

The report is saved with the recording, and "Judge again" in the recording's window replaces it. If
scorecards are on, a Markdown file is committed and pushed to your notes repo with your own git.

### Is the judge itself any good?

`test/judge/samples.ts` holds three made-up interviews (a strong, a solid and a weak one) with the scores
a fair judge should give. They're used twice:

- **On every push**, offline, with saved judge replies. This proves the parts around the AI: that it's
  shown the whole interview, that made-up quotes are thrown out, that one wild run can't move a score, and
  that the report comes out right. It can't prove that a real AI scores fairly. The replies are written by
  hand until you save real ones.
- **When you run `npm run judge:check`**, with your real AI tool. This does test the scoring. It takes four
  judge calls for each sample (add `-- -t weak` to run one). When the scores are fair, the replies are
  saved in `test/judge/recorded/`; commit them and the tests replay those instead. If the judge's
  instructions change later, the tests print a reminder to run it again.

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
| `test/` | Vitest (app and bridge) and pytest (Python helpers), with stand-in programs in `test/fixtures` and sample interviews in `test/judge` |

## Safety rails in the bridge

- Listens on `127.0.0.1` only, and refuses requests whose `Host` or `Origin` isn't the app itself.
- The AI tool's command comes only from `design-bar.config.json` on disk, never from the browser.
  Model names from the browser are checked against a strict pattern before they reach a command line.
- Commands run without a shell (except Windows, where the prompt must go through stdin), in an empty
  temporary folder, with tools turned off where the tool allows it.
- Backup and scorecard folders must be inside your home folder; file paths are plain segments only.
- Scorecard pushes commit only their own file and never force-push.
- The app never reads, copies or stores any tool's login or tokens.
