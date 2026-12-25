# CLAUDE.md

Instructions for Claude when working on the Solve Out Loud codebase (built on SystemDesign.ai).

## Project Overview

Solve Out Loud (built on SystemDesign.ai) is a browser app, run locally with Claude Code or Codex (see LOCAL_SETUP.md) or as an Electron desktop app, for practicing system design, coding, low-level design and leadership interviews. Users draw architecture diagrams on an Excalidraw canvas, record their sessions (drawing + audio), interact with an AI interviewer chatbot, and receive AI-powered evaluations.

## Tech Stack

- **Electron** (v31) — desktop shell with context-isolated preload bridge
- **React 18** + **TypeScript** — renderer process UI
- **Vite** + `vite-plugin-electron` — build tooling, dev server on 127.0.0.1
- **Excalidraw** (v0.18) — embedded canvas component
- **Radix UI** — dialog, scroll-area, collapsible primitives
- **Lucide React** — icons
- **Vanilla CSS** — single `src/styles.css` file, no Tailwind

## Architecture

### Two-Process Model

- **Main process** (`electron/main.ts`) — handles all file I/O via IPC handlers. Stores data in `app.getPath("userData")/canvases/`. No database — just JSON files and a canvas index.
- **Renderer process** (`src/`) — React app. Communicates with main via `window.canvasAPI`, `window.recordingAPI`, `window.settingsAPI`, `window.recorderAPI` (exposed in `electron/preload.ts`).

### Key Modules

| Directory | Purpose | External API |
|---|---|---|
| `src/canvas/` | Canvas CRUD, serialization, theme normalization | Main process IPC |
| `src/recorder/` | Recording engine, diff-based event capture, audio recorder, transcription merge | Browser MediaRecorder API |
| `src/chatbot/` | Interviewer chatbot prompts and logic | OpenRouter |
| `src/judge/` | Judge evaluation prompts, report parsing | OpenRouter |
| `src/questions/` | Interview question generation with domain selection | OpenRouter |
| `src/openrouter/` | Chat completion client with retries and timeouts | openrouter.ai/api/v1 |
| `src/gemini/` | Audio transcription via Gemini generateContent | generativelanguage.googleapis.com |
| `src/settings/` | Settings types, defaults, validation, React context | Main process IPC |
| `src/components/` | All React UI components | — |

### Data Flow

1. Canvas data is auto-saved as `.excalidraw` JSON files via IPC
2. Recordings are saved as `{sessionId}.json` in each canvas's `recordings/` dir
3. Audio is saved as `{sessionId}.webm` alongside recording JSON
4. Judge reports are saved as `{sessionId}.judge.json`
5. Settings are stored in `userData/settings.json`

### Recording Engine

The `Recorder` class (`src/recorder/Recorder.ts`) captures canvas changes by diffing scene snapshots. It:
- Produces semantic events (element_created, element_moved, text_edited, etc.)
- Coalesces rapid changes into single events
- Stores periodic snapshots every 10 events
- Supports pause/resume
- Records audio via `AudioRecorder` (WebM chunks)

### AI Integration

- **OpenRouter** (`src/openrouter/chatCompletion.ts`): Single `chatCompletion()` function with retry logic (3 retries, exponential backoff), 2-minute timeout. Used by judge, chatbot, and question gen.
- **Gemini** (`src/gemini/client.ts`): `transcribeAudio()` converts audio blobs to base64, sends to Gemini with structured JSON output schema. Supports chunked transcription for long audio.

## Conventions

- **TypeScript strict mode** — `strict: true` in tsconfig
- **No default exports** — everything uses named exports
- **Type imports** — use `import type` for type-only imports
- **Functional React** — no class components, hooks only
- **State in App.tsx** — main application state lives in `AppContent`, not in a state management library
- **CSS** — all styles in `src/styles.css`, no CSS modules or CSS-in-JS
- **No utility libraries** — no lodash, no axios. Uses native `fetch`, `crypto.randomUUID()`, etc.

## Local mode (Claude Code or Codex + Whisper)

To set up and run the app locally with Claude Code or Codex as the AI and local Whisper for
transcription (no API keys), follow `LOCAL_SETUP.md`. Key files: `server/local-ai-server.mjs`,
`server/transcribe.py`, `src/shared/lib/ai/localMode.ts`. `server/codex.mjs` talks to Codex. Never read or
reuse Claude Code's or Codex's login or tokens; only run the `claude` or `codex` program.

## Commands

```bash
npm run dev          # Start dev server + Electron
npm run build        # TypeScript compile + Vite build
npm run local        # Local mode: build + start server at http://127.0.0.1:5180 (see LOCAL_SETUP.md)
npm run build:web    # Plain web build (keys in Settings)
npm run partner:check # Tries to talk the real AI partner round its limits (21 short requests)
npm run judge:check  # Sample interviews against the real judge (uses the plan: 42 judge calls)
npm run dist:mac     # Build + package for macOS
npm run dist:linux   # Build + package for Linux
```

## Important Patterns

- The `window.*API` objects are typed in `src/vite-env.d.ts`
- The app used to be called Design Bar. Old config files, backup folders, settings, variables and the voice model must keep working: `server/config-file.mjs`, `OLD_BACKUP_DIR` in the server, `withNewDefaults`, `renameOldKeys`, tested in `test/server/old-names.test.mjs`
- Canvas theme is normalized via `normalizeCanvasTheme()` — only "dark" or "light"
- The Excalidraw component is keyed by `activeCanvasId` to force remount on canvas switch
- Recording sessions include a `schemaVersion` field (currently "1.3")
- The judge lives in `src/features/judge/` — `lib/runJudge.ts` judges three times and combines the runs, `lib/timeline.ts` turns the recording into numbered lines, `lib/evidence.ts` checks every quote against them, `model/rubric.ts` is the scoring guide and `model/reading-list.json` the only source of links. See "When you stop" in `docs/ARCHITECTURE.md`; after changing the prompt or rubric, `npm run judge:check` tries it on the sample interviews with the real AI tool
- Problems about building AI agents are system design interviews whose question says "AI agent" (`src/shared/lib/agentQuestion.ts`). They add probes and curveballs for Hobbs, two rubric areas and `agent-reading-list.json`; prompts for classic questions stay as they are
- `src/pages/ProblemsPage` lists the problems of each kind by number: system design in `sampleQuestions.ts`, coding in `problems.ts`, low-level design in `designProblems.ts`. A number never changes; a new problem takes the next free one of its kind
- The level is asked before every new interview and kept with it (`CanvasMeta.level`, `InterviewMeta.level`); the one in Settings is only the suggestion. Each level has its own text for Hobbs (`LEVEL_PROBING`, one in each of the three interviewer prompts) and its own bars in the three rubrics. "principal" is an old name for `senior-staff`
- Hobbs's personalities (warm, rushed, skeptical, quiet) are picked after the level in `LevelDialog` and kept as `CanvasMeta.personality`; "surprise" is the default and is drawn at each start (`whoYouGet`), so who it was is only in `InterviewMeta.personality`. What they say is in `src/features/chatbot/api/personalities.ts`, added at the end of whichever interviewer prompt is used. A personality changes how he sounds, never what he gives away or asks for, and the judge must never be told it. Older interviews have none: that's the usual Hobbs
- Coding interviews: `src/pages/CodingPage`, `src/features/coding`, `src/entities/coding`; saved as a canvas with `kind: "coding"`. The runner is `server/code-runner.mjs`: keep its limits and the request checks, and see "Running your code" in `docs/ARCHITECTURE.md`. Problems are written for this app; never copy text, examples or tests from LeetCode or similar sites
- Low-level design interviews use the same page and runner, with `kind: "low-level-design"`; a problem with a `change` is one (`isLowLevelDesign`). Problems are in `designProblems.ts`, prompts in `buildLowLevelPrompt.ts` and `buildLowLevelJudgePrompt.ts`, the rubric in `lowLevelRubric.ts`. Hobbs must never hear that a change is coming or see the judge's notes. The coding screen and its prompts stay as they are
- The AI partner in low-level design (`src/features/partner`, `src/processes/partner`) must never do the candidate's thinking: it asks about what's open, then writes only what they guided it to, checked again in `checkReply` and `lib/limits.ts`. It must never overwrite what the candidate typed (`codeEdits.ts`). It always runs on the smallest model (`onlyFamily`, `checkFamily` in the server) with no setting to change that and no quiet switch to a bigger one. After changing its prompt or limits, `npm run partner:check` tries it for real
- Leadership rounds: `src/pages/ThemesPage`, `src/pages/LeadershipPage`, `src/features/leadership`, `src/entities/leadership`; saved with `kind: "leadership"`, and recognized in a recording by `interview.leadership`. Themes, questions and what a strong answer has are in `themes.ts`, written for this app: never copy a company's questions or principles. Hobbs must never see `strong`, coach or suggest an answer, and the judge must never make up a detail. Stories are about real people: they stay in the browser and the backup folder, out of git scorecards (`scorecard.ts`), and no sample may use a real one
- Colours each have one job, set at the top of `src/styles.css`: blue (`--brand`) is what you press and Hobbs; green, amber and red are how it went; each kind of interview has its own (`--kind`, `--kind-text`), which a page gets from `data-kind` on its outer element and shows with `src/widgets/KindIcon`. A new kind needs all three. Check new colours in light and dark: text at 4.5:1, icons at 3:1
- The chatbot prompt is in `src/chatbot/buildChatbotPrompt.ts` — it keeps the AI in character as a human interviewer: it probes and pushes back, gives graduated hints when the candidate is stuck, never reveals the solution, and keeps replies short and plain because they're read aloud (browser speech, `src/shared/lib/audio/speech.ts`)

## Common Tasks

- **Adding a new IPC channel**: Add handler in `electron/main.ts`, expose in `electron/preload.ts`, add type in `src/vite-env.d.ts`
- **Adding a new setting**: Add field to `Settings` type in `src/entities/settings/model/types.ts`, update `defaultSettings`, add a row in `src/pages/SettingsPage/SettingsPage.tsx`
- **Adding a new recorded action**: Add to `RecordedAction` union in `src/recorder/types.ts`, emit via `recorder.recordCustomEvent()`
- **Changing AI behavior**: Edit the system prompt in `buildJudgePrompt.ts`, `buildChatbotPrompt.ts`, or `generateQuestion.ts`

## Behavioral Guidelines

These guidelines reduce common LLM coding mistakes. Bias toward caution over speed.

### 1. Think Before Coding
Don't assume. Don't hide confusion. Surface tradeoffs.

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First
Minimum code that solves the problem. Nothing speculative.

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.
- Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes
Touch only what you must. Clean up only your own mess.

**When editing existing code:**
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

**When your changes create orphans:**
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.
- **The test:** Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution
Define success criteria. Loop until verified.

**Transform tasks into verifiable goals:**
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

**For multi-step tasks, state a brief plan:**
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.
