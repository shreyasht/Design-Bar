# Contributing to Solve Out Loud

Thanks for helping. Bug reports, fixes, new sample questions, coding and low-level design problems, and reading links are all welcome. For ideas on where to start, see [TODO.md](TODO.md). Please be kind and constructive: see the [code of conduct](CODE_OF_CONDUCT.md).

## Set up for development

```bash
git clone <your fork's URL> solve-out-loud
cd solve-out-loud
npm run setup          # packages, Python environment, Whisper and Kokoro, AI tool check
npm run local          # build once and start at http://127.0.0.1:5180
```

For hot reload, run `npm run local:server` in one terminal and `npm run dev:local` in another, then open
http://127.0.0.1:5173 (Vite forwards `/api` to the server).

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the pieces fit together and where the code
lives.

## How the bridge and AI backends work

The browser app never picks commands. It calls the local bridge (`server/local-ai-server.mjs`) on
`127.0.0.1`, which:

- answers `/api/chat` with the configured AI tool (`server/ai-backends.mjs`),
- transcribes with a long-running Whisper worker (`server/transcribe.py --serve`),
- speaks with a long-running Kokoro worker (`server/tts.py --serve`),
- compiles and runs the code from coding and low-level design interviews (`server/code-runner.mjs`),
- mirrors data to the backup folder and, if asked, commits scorecards to a git repo.

Claude Code (`claude -p`) is in `local-ai-server.mjs`: one process is started ahead of time for each reply.
Codex (`codex app-server`) is in `server/codex.mjs`: one process stays running for all of them. It uses a part of
Codex that OpenAI calls experimental, to keep people's own settings and tools out of an interview, so after a Codex
update try `node test/codex-check.mjs`. It runs the real Codex with a stand-in for OpenAI, and needs no sign-in.

Rules for any backend: never read, copy or store the tool's credentials; build commands as argument
lists, not shell strings; keep anything that chooses a command in `solve-out-loud.config.json`, never in a
request from the browser.

## Adding a system design question

The numbered list is in `src/features/questions/model/sampleQuestions.ts`: classics, and problems about building
AI agents. Give yours the next free number; numbers never change. Keep them open-ended, and don't give away what's hard. An agent problem has to say
"AI agent" (see `src/shared/lib/agentQuestion.ts`): that's how Hobbs and the judge know to cover what matters
for agents. Don't name a vendor, model or framework.

## Adding a coding problem

Problems are in `src/features/coding/model/problems.ts`. Add yours to the end of the list with the next
free number, a statement whose first sentence says what it's about (the list shows it), two or three examples, the limits, the signature, hidden tests and a follow-up for Hobbs to ask.

- Write it yourself. The ideas behind well-known problems are free to use; the text, examples and test data
  of LeetCode and other sites aren't. Give it a story of its own.
- Make the hidden tests catch the usual mistakes, and one large enough that a slow approach runs out of time.
- Give hidden tests a name that says what they check. It shows after the interview.
- Put a solution in `test/fixtures/solutions/<id>.java`. The tests run it against everything, with real Java.

## Adding a low-level design problem

Problems are in `src/features/coding/model/designProblems.ts`, with numbers of their own. The same rules hold, and also:

- The tests may only use one front class. Its brief says what it does, never which classes to have.
- Add one change to the requirements that a good design takes in one place, with examples and hidden tests of its own.
- Add notes for the judge: which rules need a home of their own, and who owns which state.
- Put two very different designs in `test/fixtures/designs/<id>/`, `many-classes.java` and `one-class.java`,
  and both again with the change built (`many-classes.changed.java`). All of them have to pass.

## Adding to the leadership round

Themes and their questions are in `src/entities/leadership/model/themes.ts`. Write them yourself: don't copy a
company's questions or principles, and don't name a company. The questions for `lead` must work for someone who
manages nobody. What a strong answer has goes in `strong`, in plain words; Hobbs never sees it.

## Adding to the reading list

After an interview, the feedback links to articles on the topics to work on. The judge only names topics;
the links come from `reading-list.json` (system design), `agent-reading-list.json` (added to it for
problems about AI agents), `coding-reading-list.json`, `low-level-reading-list.json` and `leadership-reading-list.json` in
`src/features/judge/model/`. To add one, put a title, a source and an
address under a topic that's already there, or add a topic with a short `about`, which is what the judge
chooses by.

- Open the page yourself first. It should be free to read without signing in, and explain the idea well.
- Prefer the original source: engineering blogs, papers, official guides, well-known books that are free online.
- Use the page's plain `https` address, without tracking or anything else after a `?` or `#`.
- Link to it; don't copy text from it.

`npm run check:links` opens every link and names the ones that are gone. GitHub runs it when the list changes.

## Changing the judge

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#when-you-stop) explains how judging works. The rubric is in
`src/features/judge/model/rubric.ts` and the instructions in `src/features/judge/api/buildJudgePrompt.ts`;
coding interviews have `codingRubric.ts` and `buildCodingJudgePrompt.ts`, low-level design has
`lowLevelRubric.ts` and `buildLowLevelJudgePrompt.ts`, and leadership rounds have `leadershipRubric.ts` and
`buildLeadershipJudgePrompt.ts`. After changing any of them, run
`npm run judge:check`: it puts eleven made-up interviews in front of your real AI tool and fails if the scores
aren't fair. It uses your plan, 42 judge calls in all; `npm run judge:check -- -t weak-gift-card` runs one. Sample interviews must
be made up, never someone's real session.

## Changing the AI partner

Its instructions are in `src/features/partner/api/askPartner.ts`, and the check on its answers in
`src/features/partner/lib/limits.ts`. After changing either, run `npm run partner:check`: it tries thirteen ways
to get the design out of your real partner, and checks that it asks when something is open and writes when
nothing is. That's 21 short requests on the smallest model. Read the answers it prints too. If you find a way round the limits, add it to
`test/partner/attempts.ts`.

## Tests and checks

```bash
npm test              # Vitest: app and bridge, with stand-ins for every external program
npm run coverage      # the same with a coverage report (coverage/index.html)
npm run test:python   # pytest for server/transcribe.py and server/tts.py
npx tsc -p tsconfig.json
```

Tests must run without network access, models or a signed-in AI tool. The code runner's tests use real Java
and are skipped if you don't have it; GitHub runs them on Linux and macOS. Put stand-in programs in
`test/fixtures`. Every pull request runs the same tests with coverage, CodeQL, `npm audit`,
`pip-audit` and gitleaks; please keep them green and add tests for what you change.

## Code style

- TypeScript in `src/` follows the existing feature-sliced layout (`pages`, `processes`, `features`,
  `entities`, `shared`). See [CLAUDE.md](CLAUDE.md) for conventions.
- The bridge uses Node built-ins only, so it runs without extra packages. Keep it that way.
- Write comments and UI text in plain, short sentences.
- Don't add telemetry, accounts or anything that sends data anywhere except the user's own AI tool.

## Pull requests

- Keep each pull request to one change, and describe what a user would notice before and after.
- Fill in the pull request template, including how you tested it.
- By contributing you agree your work is released under the [MIT License](LICENSE).
