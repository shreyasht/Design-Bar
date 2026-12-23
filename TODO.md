# To do

Things that would make Design Bar easier to try and to contribute to, from a first-time visitor's
point of view (December 2026). Pick one up, or open an issue to talk it through first.

| # | What | Why it matters | Who |
|---|---|---|---|
| 1 | **Add a demo GIF** at the top of the README (steps in [docs/RECORDING_A_DEMO.md](docs/RECORDING_A_DEMO.md)). | It's the first thing visitors see, and right now it's a placeholder. | Maintainer |
| 2 | **Remove or clearly mark leftovers from earlier plans:** the Electron desktop app (on Electron 31, which is out of support), the Netlify web build and the API-key setup guide (`docs/API_SETUP.md`). | It's unclear what's actually supported. | Open to anyone |
| 3 | **Finish small details:** use the real clone URL in the README instead of "this repository's URL", and add a `repository` field to `package.json`. | Copy-paste setup should just work. | Open to anyone |
| 4 | **Use one set of level names everywhere.** The tagline says EM, Senior EM and Principal; the text also lists Senior and Staff. | Mixed names make the grading look unclear. | Open to anyone |
| 5 | **Update the agent notes** (`AGENTS.md`, `CLAUDE.md`), which still describe an Electron-first app. | Coding agents and contributors read them first. | Open to anyone |
| 6 | **Add code style checks:** ESLint and Prettier, run in CI. | Keeps contributions consistent. | Open to anyone |
| 7 | **Publish a first release:** a version tag, a changelog, and CI and license badges in the README. | Shows the project is maintained and gives people a version to refer to. | Maintainer (tag); anyone (changelog, badges) |
| 8 | **Offer a text-only quick start** that skips Whisper and Kokoro (no Python, no 355 MB of models), with voice as an optional next step. | Lets people try it in a couple of minutes. | Open to anyone |
| 9 | **Add a roadmap and "good first issue" labels** on GitHub issues. | Gives helpers an easy place to start. | Maintainer (labels); anyone (roadmap) |
| 10 | **Set the repository description and topics** on GitHub. | Helps people find the project. | Maintainer |
