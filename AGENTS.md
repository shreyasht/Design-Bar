# Agent Instructions

## Project

Solve Out Loud (built on SystemDesign.ai) — a React + TypeScript app that runs in the browser with Claude Code or Codex, for practicing system design, coding, low-level design and leadership interviews. Users draw on an Excalidraw canvas or write code, talk with an AI interviewer, and get AI-scored evaluations.

To set the app up on someone's computer, follow `LOCAL_SETUP.md`. The app only runs the unmodified `claude` or `codex`
program: never read, copy or reuse either one's login or tokens.

## Stack

- React 18, TypeScript (strict), Vite, Excalidraw 0.18
- Radix UI primitives, Lucide icons, vanilla CSS (`src/styles.css`)
- No Tailwind, no state management library, no utility libraries

## Structure

```
index.html         # The app; scorecards.html is the read-only page for a phone
server/            # The server on your computer: AI tool, voices, code runner, backup (local-ai-server.mjs starts it)
src/
  App.tsx          # Root component: which page is open
  app/providers/   # Settings and toast contexts
  pages/           # One folder per screen (Home, Editor, Coding, Leadership, Scores...)
  widgets/         # Larger parts shared by pages (chat panel, toolbar, sidebar...)
  processes/       # Hooks that run an interview: canvas, chatbot, recording, AI partner, clock
  features/        # canvas, chatbot, coding, judge, leadership, partner, phone, questions, recorder, settings
  entities/        # Types and small logic for the things that are saved
  shared/          # AI calls, audio, storage, common components
  styles.css       # All CSS (single file)
  vite-env.d.ts    # Types of the storage APIs on window
```

## Key Patterns

- **Storage**: the browser's IndexedDB, behind `window.canvasAPI.*`, `window.recordingAPI.*`, etc. (`src/shared/lib/storage/browserStorage.ts`, types in `src/vite-env.d.ts`). In local mode a copy goes to a backup folder through the server.
- **Recording engine**: `Recorder` (`src/features/recorder/model/Recorder.ts`) diffs Excalidraw scene snapshots to produce semantic events (element_created, element_moved, text_edited, etc.) and coalesces rapid changes.
- **AI calls**: All go through `chatCompletion()` in `src/shared/lib/ai/chatCompletion.ts`: to the local server in local mode, to OpenRouter in the plain web build. `src/shared/lib/gemini/geminiClient.ts` turns audio into text the same way (Whisper, or Gemini).
- **Named exports only** — no default exports anywhere.
- **Type imports** — always use `import type` for type-only imports.
- **State management**: React hooks in the pages and in `src/processes/`. No Redux/Zustand.

## Commands

```
npm run local        # Type check, build and start the app at http://127.0.0.1:5180
npm run dev:local    # Hot reload; run `npm run local:server` alongside it
npm run local:check  # What is set up and what is missing
npm test             # Tests (no models or network needed)
```

## How to Add Things

- **New storage call**: add it in `src/shared/lib/storage/browserStorage.ts` → type in `src/vite-env.d.ts`
- **New setting**: field in `src/entities/settings/model/types.ts` (type + default) → row in `src/pages/SettingsPage/SettingsPage.tsx`
- **New recorded action**: add to `RecordedAction` union in `src/entities/recording/model/types.ts` → emit via `recorder.recordCustomEvent()`
- **Change AI prompts**: edit the prompt files in `src/features/judge/api/`, `src/features/chatbot/api/`, `src/features/partner/api/` or `src/features/questions/api/generateQuestion.ts`

## Rules

- Keep all styles in `src/styles.css` — no CSS modules, no CSS-in-JS, no Tailwind
- Use native APIs (`fetch`, `crypto.randomUUID()`) — no axios, no lodash
- Functional components only, hooks only — no class components
- TypeScript strict mode — no `any` unless unavoidable (Excalidraw types are loose)
- Canvas theme must go through `normalizeCanvasTheme()` — only "dark" or "light"
- Excalidraw component is keyed by `activeCanvasId` to force remount on switch
- Recording schema version is "1.3" — bump if changing the session format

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
