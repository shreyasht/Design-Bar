# Contributing to Design Bar

Thanks for helping. Bug reports, fixes, new sample questions, reading links and presets for more AI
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

The browser app never runs commands. It calls the local bridge (`server/local-ai-server.mjs`) on
`127.0.0.1`, which:

- answers `/api/chat` with the configured AI tool (`server/ai-backends.mjs`),
- transcribes with a long-running Whisper worker (`server/transcribe.py --serve`),
- speaks with a long-running Kokoro worker (`server/tts.py --serve`),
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

## Adding to the reading list

After an interview, the feedback links to articles on the topics to work on. The judge only names topics;
the links come from `src/features/judge/model/reading-list.json`. To add one, put a title, a source and an
address under a topic that's already there, or add a topic with a short `about`, which is what the judge
chooses by.

- Open the page yourself first. It should be free to read without signing in, and explain the idea well.
- Prefer the original source: engineering blogs, papers, official guides, well-known books that are free online.
- Use the page's plain `https` address, without tracking or anything else after a `?` or `#`.
- Link to it; don't copy text from it.

`npm run check:links` opens every link and names the ones that are gone. GitHub runs it when the list changes.

## Changing the judge

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#when-you-stop) explains how judging works. The rubric is in
`src/features/judge/model/rubric.ts` and the instructions in `src/features/judge/api/buildJudgePrompt.ts`.
After changing either, run `npm run judge:check`: it puts three made-up interviews in front of your real AI
tool and fails if the scores aren't fair. It uses your plan, 12 judge calls in all. Sample interviews must
be made up, never someone's real session.

## Tests and checks

```bash
npm test              # Vitest: app and bridge, with stand-ins for every external program
npm run coverage      # the same with a coverage report (coverage/index.html)
npm run test:python   # pytest for server/transcribe.py and server/tts.py
npx tsc -p tsconfig.json
```

Tests must run without network access, models or a signed-in AI tool. Put stand-in programs in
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
