# How Solve Out Loud works

Solve Out Loud is a web app that runs in your browser and talks to a small server on your own computer.
That server runs the AI tool, Whisper, Kokoro and the code you write in an interview. Nothing listens beyond `127.0.0.1`.

```mermaid
flowchart LR
  subgraph Browser["Your browser (http://127.0.0.1:5180)"]
    Canvas["Excalidraw canvas or code editor<br/>+ recorder"]
    Pill["Hobbs voice pill<br/>(hands-free mic, VAD)"]
    Home["Home, problems, scores,<br/>past interviews, settings"]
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
    Run["/api/run"]
  end

  subgraph AI["AI tool (your own sign-in)"]
    Claude["Claude Code<br/>claude -p (default, kept warm, streamed)"]
    Codex["Codex<br/>codex app-server (kept running, streamed)"]
  end

  Whisper["faster-whisper<br/>server/transcribe.py"]
  Kokoro["Kokoro<br/>server/tts.py"]
  Java["Java, with limits<br/>server/code-runner.mjs"]
  Disk[("~/SolveOutLoud<br/>plain-file backup")]
  Repo[("Your notes repo<br/>(optional scorecards)")]
  Cloud(("The AI provider<br/>your tool talks to"))

  Browser -- "prompts, audio, text (localhost)" --> Bridge
  Chat --> Claude
  Chat -- or --> Codex
  Claude -. "prompts only" .-> Cloud
  Codex -. "prompts only" .-> Cloud
  STT --> Whisper
  TTS --> Kokoro
  Run --> Java
  Backup --> Disk
  Feedback -- "git commit + push (your git)" --> Repo
```

The same picture in plain text:

```
 Browser (127.0.0.1:5180)                    Local bridge (127.0.0.1 only)            On your computer
 ┌──────────────────────────────┐            ┌──────────────────────────┐
 │ Canvas or editor + recorder  │            │ /api/chat ───────────────┼──► Claude Code or Codex ──► AI provider
 │ Hobbs voice pill (mic, VAD)  │──localhost─│ /api/transcribe ─────────┼──► faster-whisper (transcribe.py)     (prompts only)
 │ Home, scores, settings       │            │ /api/tts ────────────────┼──► Kokoro (tts.py)
 │ IndexedDB (all your data)    │            │ /api/run ────────────────┼──► Java, with limits (code-runner.mjs)
 │                              │            │ /api/backup/* ───────────┼──► ~/SolveOutLoud (plain files)
 └──────────────────────────────┘            │ /api/feedback ───────────┼──► git commit + push to your notes repo (optional)
                                             └──────────────────────────┘
```

## Starting and stopping

`useInterviewer.ts` ties Hobbs to the recording, on every interview page. **Start interview** starts the recording;
once it runs, `openInterview` says his welcome and opens the mic, and when it stops, `endInterview` silences him and
closes it. Resuming an unfinished interview works the same way, with a short "Welcome back". Browsers play sound only
after a click, so the click itself calls `unlockSpeech`. If the mic is blocked he still talks, and the transcript opens
so you can type. An interview that's stopped in its first minute, when only Hobbs has said something, isn't kept or scored.

The bridge keeps Kokoro, Whisper and the AI tool loaded while an interview runs: the page holds a
connection to `/api/interview` open, so a long silence doesn't count as idle. After 10 minutes with no
interview running and nothing asked of them, it stops all three to free their memory. Opening an interview
starts them again (`useKeepAiLoaded.ts`).

## One interview turn, hands-free

Hobbs gets a head start while you're still quiet, so the steps below overlap instead of waiting for
each other (`src/features/chatbot/lib/voiceTurn.ts`).

1. The mic stays open. A small voice-activity detector in the browser (`ConversationListener.ts`) notices
   every pause of 0.4 s and sends the words so far, as a WAV, to `/api/transcribe`.
2. Whisper, already loaded in a long-running worker, transcribes it with a fast setting for short turns.
   Its own speech filter (Silero) throws out coughs and clicks.
3. If you look finished, Hobbs prepares his reply in silence: your words, the question, the chat so far, what's on the canvas (as text) and the interviewer's
   instructions go to `/api/chat`.
4. The bridge hands them to a `claude -p` process it started ahead of time, or to the `codex app-server`
   it keeps running, and streams the reply back as it's written.
5. As each sentence arrives, the browser asks `/api/tts` for audio from Kokoro. A long first sentence
   is split at a comma, so its first words are ready sooner.
6. Your turn ends after 2 s of quiet (a setting; an answer that ends on "um", "and" or "so" gets a few
   seconds more). Only then are your words shown and is Hobbs heard, right away if his reply is ready.

If you go on before he's heard, the prepared reply is stopped, also in Claude Code or Codex, and your words are
joined into one answer. Each dropped reply is a model call on your plan, so after two in one answer he
waits longer before preparing another, and after four he waits for the end of your turn.

If you talk over him, he stops in about 0.2 s. Your words are transcribed to see whether you meant it:
a cough, "mm-hmm" or his own voice in your mic, and he goes on from the same word; anything else is your
turn, and the chat and the recording keep only what you heard. The browser console shows how long each
turn took, from your last word to his first (`[turn]`).

Everything is saved to IndexedDB as it happens and mirrored to `~/SolveOutLoud`, so a refresh or crash
loses nothing. Audio is nearly all of what an interview takes up, so only the five newest recordings keep
theirs in the browser. From the home page, `keepOldAudioOnDisk` (`browserStorage.ts`) reads each older file
back from the folder, and removes the browser's copy only when the two are the same. The app then plays it
from the folder. With backup off, nothing leaves the browser.

## The browser's Back button

`src/app/useScreens.ts` keeps the open screen in the browser's history: the home page, then the interview one step
after it. Back from an interview goes home, and Forward or a refresh opens it again. While an interview is running,
Back asks first (`useLeaveInterview.ts`). Leaving saves it unfinished, the way a refresh does, so it can be resumed;
the clock stops and the microphone closes. A dialog that's open is closed first (`src/shared/lib/backButton.ts`).
Settings is a page too. Opened from an interview it covers it, and the interview goes on underneath, clock and
microphone included, so nothing is lost and Back returns to it.
Closing the tab, refreshing, or pressing Back twice very fast during an interview brings up the browser's own question.

## Using fewer tokens

Claude remembers nothing between turns, so every turn sends the whole conversation again. That's what makes a
long interview use up a plan. Two things keep it small without leaving anything out:

- **The start never changes.** The instructions come first, then the conversation, word for word as it was the turn
  before. What does change, the clock and your canvas or code, comes last (`rightNow` in `buildChatbotPrompt.ts`).
  Claude can then reuse what it read a turn ago at a twentieth of the price. Put anything that changes further up
  and that's lost, so `test/app/fewer-tokens.test.ts` checks it.
- **The bridge says what to keep.** `promptPieces` in `server/local-ai-server.mjs` marks the end of the
  conversation, and turns off Claude Code's own marks, which sit on the part that's different every turn. What's
  marked is kept for an hour after its last use. The judge's three runs read the interview once: two wait until the first has started.

Your canvas or code goes along whole, not as "what changed", because Claude starts fresh every turn. There's
no summary of older turns either: writing one costs more than it saves here, and Hobbs would lose details.

**With Codex** it works differently, because OpenAI reuses only what was read in the same Codex thread. So the
bridge (`server/codex.mjs`) keeps an interview in one thread and sends just what's new each turn, with the clock and
your canvas or code. It finds the thread by comparing the conversation word for word, so the rule above matters here
too. If you talk over a reply, the thread goes on, with a note that your full answer replaces the last message. Old
clocks and drawings pile up in a thread, so now and then the interview moves to a fresh one. In a simulated
45-minute interview that cut the cost of reading by about 70%. The judge's three runs can't share what they read.

After each reply the terminal shows a `[tokens]` line, with what the AI tool itself says was read, reused and
written since the app started. If "reused" stays near 0%, something at the start of the prompt is changing.
Codex reports nothing for a reply you talked over, so those aren't in its count.

## How Hobbs follows the canvas

`src/shared/lib/canvas/sceneGraph.ts` reads the Excalidraw scene as a graph: named boxes, which arrow
goes from where to where, and the notes around them. Every reply Hobbs writes includes that text, which
adds no extra calls.

The box he's asking about gets a soft outline until you answer. `src/features/chatbot/lib/pointing.ts` finds it
in the words of his question, so there's nothing extra in his reply to strip out, and a box he didn't name is
never outlined. `src/widgets/BoxOutlines` draws the outline over the canvas. It isn't part of your drawing, so the
undo history, the recording and the judge never see it.

He can also speak up on his own (`src/features/chatbot/lib/canvasNudge.ts`). During a recording, once the
diagram has changed and then stayed still for 15 seconds, the interviewer's model gets one short prompt:
the conversation, the canvas, and what changed since his last look. It answers "quiet" or one neutral
question. The limits: nothing in the first 4 or last 5 minutes, at least 3 minutes between looks and 6
between nudges, and 4 nudges in all. A nudge that names a technology or part you haven't mentioned is
thrown away, because that would be a hint. One that finds no quiet moment within 45 seconds, or that the
conversation has overtaken, is dropped too; he never talks over you or into your thinking time.

## Who interviews you

After the level you pick who interviews you (`LevelDialog`): Hobbs in a warm, rushed, skeptical or quiet mood,
or a surprise. Your pick is kept with the interview (`CanvasMeta.personality`). A surprise is drawn when you
press Start interview, so starting the same problem again can bring someone else, and who it was is kept with
the recording (`InterviewMeta.personality`), which is also how he's the same person after a break.

`src/features/chatbot/api/personalities.ts` has a few lines of his own for each mood (his greeting, and what he
says when you ask for time to think) and a paragraph that goes after the instructions of all four kinds of
interview. Those instructions stay word for word the same: a mood changes how he sounds, never what he asks for,
gives away or hints at. The judge is never told who you got. It's told that interviewers differ in manner
and to score only what you did. The app itself puts the name on your scorecard. Interviews from before this have no
personality, and Hobbs is his usual self in them.

## Problems about building AI agents

These are ordinary system design interviews. The only difference is the question, and its own words decide:
`src/shared/lib/agentQuestion.ts` looks for "AI agent" and the like, so it works the same for a built-in
question, a generated one and an old recording. When it matches:

- **Hobbs** gets a list of what to probe (`AGENT_PROBING` in `buildChatbotPrompt.ts`), curveballs that fit
  agents, and more words that count as a hint when he speaks up about the canvas.
- **The judge** scores two more areas, "Agent Loop & Tools" and "Agent Safety & Evaluation", is told how the
  other areas read for an agent, and can pick from `agent-reading-list.json` too. Every other area keeps its
  name and scale, so the lines on the Scores page carry on.

For any other question the instructions are exactly what they'd be without this.

## Coding interviews

A coding interview uses the same voice, clock, recorder, storage, backup and judge as system design. It's
saved like a canvas too, with `kind: "coding"` and a `coding` part that holds the code; the drawing stays
empty. What's different:

- **The problems** (`src/features/coding/model/problems.ts`) are written for this app, each with examples
  you see and hidden tests that only count during the interview. A question you paste goes to the
  interviewer's model once, which works out the method signature and tests (`api/setUpPasted.ts`). If that
  can't be done, you get a plain `main` method.
- **Hobbs** (`src/features/chatbot/api/buildCodingPrompt.ts`) gets the code and the last run with every
  reply. For hidden tests he's told only how many passed, so he can't let slip which one failed. His
  own remarks follow the same limits as on the canvas (`lib/codeNudge.ts`), wait until you've stopped
  typing, and are thrown away if they name a technique, a case or a bug you haven't mentioned.
  Typing counts as being busy, so he doesn't repeat a question while you write.
- **The recording** keeps the whole code when you pause for 4 seconds, at most every 10, and at least every
  20 while you keep typing, plus every test run.
- **The judge** has its own rubric (`model/codingRubric.ts`), instructions (`api/buildCodingJudgePrompt.ts`)
  and reading list. The code's changes and the test runs are numbered lines like everything else, and the
  final code has numbers of its own, so scores are backed by quotes from all of them. If running was
  turned off, it traces the code itself and doesn't hold that against you.

### Low-level design

A low-level design interview is a coding interview with other parts (`kind: "low-level-design"`): the same page,
editor, runner and recording. It's told apart by its problem, which has a `change`.

- **The problems** (`src/features/coding/model/designProblems.ts`) test one front class only, so any design
  behind it can pass. Each has a change to the requirements with tests of its own, and notes for the judge.
- **The change** comes 45 seconds after everything passes, or around minute 28 either way, and not with less
  than ten minutes left (`changeIsDue` in `lib/sessions.ts`). From then on the new tests count.
  It's what "curveballs" in Settings switches on and off here.
- **Hobbs** (`src/features/chatbot/api/buildLowLevelPrompt.ts`) isn't told that a change is coming, or what a
  good design looks like. Remarks of his own are thrown away if they name a pattern or a way to split classes.
- **The judge** has its own rubric (`model/lowLevelRubric.ts`), instructions (`api/buildLowLevelJudgePrompt.ts`)
  and reading list. It's told that one big class passes the tests too, and that tests failing right after
  the change are expected. The problem's notes go only into the list of what a strong answer covers.
- **The AI partner** (`src/features/partner/`, `src/processes/partner/`) sees the brief, the editor and the last
  run, never the change before it's given or the problem's notes. It leaves the design to you in two ways: its
  instructions say so (`api/askPartner.ts`), and plain code checks each answer before you see it
  (`lib/limits.ts`). An answer that brings up a class or a pattern you haven't named, or much more code than
  you've said anything about, is swapped for a line that hands the decision back. That can't catch
  everything: a hint in ordinary words gets through.
- **It asks before it writes.** With every piece of code it has to copy your own words that the code follows, and
  say what's still open. If anything is open, or those words aren't really yours, you get the question and no
  code goes in (`checkReply`).
- **Writing into the editor** (`src/entities/coding/lib/codeEdits.ts`). Each edit names the lines it goes with. The
  place is looked up when the answer is there, not when you asked, and only an exact and single match counts.
  Otherwise nothing changes and you get the code to read. Undo works the same way, so it never touches lines
  you've changed since, and Ctrl+Z takes back one answer as one step.
- **Whose code is whose.** What the partner writes is a change of its own in the recording (`by: "partner"`).
  Hobbs gets the code with its lines marked, plus the last few requests. The judge gets all of it.
- **The partner's model** is always the smallest: Haiku with Claude Code, Luna with Codex. No setting changes
  it. The server checks which model really answered, and gives an error if it was another one.

### Running your code

`POST /api/run` compiles your code with your JDK and runs the tests one by one (`server/code-runner.mjs`,
`server/java/`). Each run gets:

- its own temporary folder, deleted afterwards;
- an environment with nothing in it but what Java needs, so none of your keys or tokens;
- limits: 20 seconds to compile, 3 for each test, 20 in all, 256 MB of memory for Java's heap and 4 MB of
  output. One run at a time;
- an end: when it's over, too slow or stopped, the program and everything it started are killed.

What walls it off depends on your system:

| | Limits, clean environment | No network | Can't read your home folder | Can't write outside its folder | Can't start programs |
|---|---|---|---|---|---|
| macOS | yes | yes | yes | yes | yes |
| Linux, Windows | yes | **no** | **no** | **no** | **no** |

On a Mac this uses the system's own `sandbox-exec`, which Apple calls deprecated but still ships and uses.
If it's ever missing, a run falls back to the second row. It's a fence for your own practice code, not
something to run a stranger's program in: names of files can still be seen, and files outside your home
folder can be read. On Linux and Windows, code can do what any program you start yourself can do.

`"allowCodeRunning": false` in `solve-out-loud.config.json` turns running off, whatever the page asks. The
switch in the app only hides it.

## Leadership rounds

A leadership round is only talk, so it uses the voice, clock, recorder, storage and judge without a canvas or an
editor. It's saved with `kind: "leadership"` and a `leadership` part that holds the questions and your notes.

- **The themes** (`src/entities/leadership/model/themes.ts`) are written for this app. Each has questions for someone
  who leads without managing, for a manager and for a director, what Hobbs digs into, and what a strong answer has.
  `src/features/leadership/lib/rounds.ts` picks the questions when the round is made, so they stay the same.
- **Hobbs** (`src/features/chatbot/api/buildLeadershipPrompt.ts`) gets the questions and what to dig into, never what a
  strong answer has. He may not coach, praise or offer an example.
- **The judge** (`api/buildLeadershipJudgePrompt.ts`, `model/leadershipRubric.ts`) scores only what was said. What a
  strong answer has comes from the themes instead of a call to the AI. The questions of the round are kept in the
  recording's `interview.leadership`, which is also how it's recognized.
- **The stories** (`src/features/judge/lib/stories.ts`) in a report are quotes that code found among the candidate's own
  words. A part that isn't there is shown as missing.
- **The story bank** (`src/features/leadership/lib/storyBank.ts`) is in the browser's storage and in `stories.json` in the
  backup folder. The scorecard for git leaves out everything but scores and themes (`lib/scorecard.ts`).

## When you stop

`src/features/judge/lib/runJudge.ts` turns the recording into a report:

1. **Read the interview** (`timeline.ts`). Everything said, typed, asked and drawn becomes one list of
   numbered lines on the interview clock, split into phases (requirements, estimates, high-level design,
   deep dive, wrap-up; or understanding, approach, coding, testing, follow-up; or scope, class design, building, the change, wrap-up). Nothing said is cut. Moved and restyled boxes, repeated turns and the
   interviewer's own voice picked up by your mic are left out. The final diagram follows as text, with a
   picture as a backup.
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
6. **Add the reading.** The judge only names topics. The links come from the reading lists in `model/`, so a
   report can't hold a made-up address.

On screen the verdict is the headline, and each point is one line: what happened, then what to do instead, with the top three fixes first.
The judge writes that line along with the full advice; for scorecards saved before it did, `shortLine.ts`
takes the first sentence. Quotes, advice, reading and the reasons for each area's score open with a tap.

The report is saved with the recording, and "Judge again" in the recording's window replaces it. If
scorecards are on, a Markdown file is committed and pushed to your notes repo with your own git.

### Is the judge itself any good?

`test/judge/samples.ts` holds eleven made-up interviews (a strong, a solid and a weak one for system design,
a strong one about an AI agent and one that never opens the agent box, a strong and a weak one for coding, and the same for low-level design, where both pass every test before the change, and a strong and a weak leadership round) with the scores a fair judge should give. They're used twice:

- **On every push**, offline, with saved judge replies. This proves the parts around the AI: that it's
  shown the whole interview, that made-up quotes are thrown out, that one wild run can't move a score, and
  that the report comes out right. It can't prove that a real AI scores fairly. The replies are written by
  hand until you save real ones.
- **When you run `npm run judge:check`**, with your real AI tool. This does test the scoring. It takes four
  judge calls for each sample, three for a leadership round (add `-- -t strong-longest` to run one). When the scores are fair, the replies are
  saved in `test/judge/recorded/`; commit them and the tests replay those instead. If the judge's
  instructions change later, the tests print a reminder to run it again.

## Code map

| Path | What's there |
|---|---|
| `src/pages/` | Home, the lists of problems, Scores, Past interviews, Settings, the canvas page, the page for coding and low-level design, and the leadership round with its themes |
| `src/processes/` | Hooks that tie features together: recording, chat and hands-free mode, canvas, interview clock |
| `src/features/coding/` | Problems, editor, running tests, pasted questions |
| `src/features/` | Judge, chat interviewer, question generator and sample questions, settings, recorder |
| `src/shared/lib/ai/` | `localMode.ts`: the browser side of `/api/chat` and `/api/transcribe` |
| `src/shared/lib/audio/` | Mic capture, voice-activity detection, Kokoro and browser speech, WAV encoding |
| `src/shared/lib/storage/` | IndexedDB storage, crash-safe drafts, disk backup and restore |
| `server/local-ai-server.mjs` | The bridge (Node built-ins only): routes, origin and path checks, workers |
| `server/phone-review.mjs`, `src/pages/ScorecardsPage/` | Scorecards on your phone: the read-only server and its page |
| `server/code-runner.mjs`, `server/java/` | Finds Java, compiles and runs your code with limits |
| `server/ai-backends.mjs` | Which AI tool runs and how its command line is built |
| `server/transcribe.py`, `server/tts.py` | Whisper and Kokoro workers |
| `scripts/setup.mjs` | `npm run setup` |
| `test/` | Vitest (app and bridge) and pytest (Python helpers), with stand-in programs in `test/fixtures` and sample interviews in `test/judge` |

## Safety rails in the bridge

- Scorecards on your phone ([`server/phone-review.mjs`](../server/phone-review.mjs)) is the one thing other
  devices can reach, and only after you switch it on in Settings. It's a separate server on your local
  network address (port `PHONE_PORT`, 5181 by default) that can only read scorecards from the backup folder. It
  has no way to use the AI tool, run code, send audio or write files. A phone needs the 6-digit code from your
  screen, five wrong codes switch it off, and it's off again after a restart. It uses plain HTTP, so someone on
  the same network could read the traffic: use it on Wi-Fi you trust.
- Everything else listens on `127.0.0.1` only, and refuses requests whose `Host` or `Origin` isn't the app itself.
  Anything that changes or runs something must come from the very address the app is open at, and
  requests that a browser marks as coming from another site are refused outright. So another website, or
  another program's page on a different port, can't have code run.
- Code you run gets the limits described in [Running your code](#running-your-code).
- The AI tool's command comes only from `solve-out-loud.config.json` on disk, never from the browser.
  Model names from the browser are checked against a strict pattern before they reach a command line.
- Commands run without a shell (except Windows, where the prompt must go through stdin), in an empty
  temporary folder, with tools turned off where the tool allows it.
- Backup and scorecard folders must be inside your home folder; file paths are plain segments only.
- Scorecard pushes commit only their own file and never force-push.
- The app never reads, copies or stores any tool's login or tokens.
