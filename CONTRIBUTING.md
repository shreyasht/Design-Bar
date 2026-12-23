# Contributing to Design Bar

Thanks for helping. Bug reports, fixes, new sample questions and coding problems, reading links and presets for more AI
tools are all welcome. For ideas on where to start, see [TODO.md](TODO.md). Please be kind and constructive: see the [code of conduct](CODE_OF_CONDUCT.md).

## Set up for development

```bash
git clone <your fork's URL> design-bar
cd design-bar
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
- compiles and runs the code from coding interviews (`server/code-runner.mjs`),
- mirrors data to the backup folder and, if asked, commits scorecards to a git repo.

Claude Code is special-cased: one `claude -p` process is started ahead of time and its reply is
streamed. Every other tool goes through the generic command runner.

### Adding a preset for another AI tool

1. Check the tool's docs for a non-interactive mode that reads a prompt (stdin or an argument) and
   prints only the reply, and for flags that turn off tools, sessions and project context files.
2. Add a preset next to `PI_PRESET` in `server/ai-backends.mjs` (command, `args` with placeholders,
   `modelArgs`), add its name to the list in `resolveBackend`, and give it role defaults in
   `ROLE_DEFAULTS`.
3. Add tests in `test/server/ai-backends.test.mjs`, and an end-to-end test with a stand-in script in
   `test/fixtures` if the tool needs anything unusual (like reading the reply from a file).
4. Document it in the README's "Choose your AI tool and models" section.

Rules for any backend: never read, copy or store the tool's credentials; build commands as argument
lists, not shell strings; keep anything that chooses a command in `design-bar.config.json`, never in a
request from the browser.

## Adding a system design question

The questions on the home page are in `src/features/questions/model/sampleQuestions.ts`: classics, and problems
about building AI agents. Keep them open-ended, and don't give away what's hard. An agent problem has to say
"AI agent" (see `src/shared/lib/agentQuestion.ts`): that's how Jarvis and the judge know to cover what matters
for agents. Don't name a vendor, model or framework.

## Adding a coding problem

Problems are in `src/features/coding/model/problems.ts`. Add yours to the list with a statement, two or
three examples, the limits, the signature, hidden tests and a follow-up for Jarvis to ask.

- Write it yourself. The ideas behind well-known problems are free to use; the text, examples and test data
  of LeetCode and other sites aren't. Give it a story of its own.
- Make the hidden tests catch the usual mistakes, and one large enough that a slow approach runs out of time.
- Give hidden tests a name that says what they check. It shows after the interview.
- Put a solution in `test/fixtures/solutions/<id>.java`. The tests run it against everything, with real Java.

## Adding to the reading list

After an interview, the feedback links to articles on the topics to work on. The judge only names topics;
the links come from `reading-list.json` (system design), `agent-reading-list.json` (added to it for
problems about AI agents) and `coding-reading-list.json` in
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
coding interviews have `codingRubric.ts` and `buildCodingJudgePrompt.ts`. After changing any of them, run
`npm run judge:check`: it puts seven made-up interviews in front of your real AI tool and fails if the scores
aren't fair. It uses your plan, 28 judge calls in all; `npm run judge:check -- -t weak-gift-card` runs one. Sample interviews must
be made up, never someone's real session.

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
