# Privacy and usage

The short version is in the [README](../README.md#privacy-and-usage). These are the details.

- **Your audio and transcripts stay on your computer.** Your voice is transcribed by Whisper on your
  machine, Hobbs's voice is made by Kokoro on your machine (or, if Kokoro isn't set up, by your browser's own
  voices, some of which are made online), and your canvases, recordings, chats and
  scores are kept in your browser's storage and in `~/SolveOutLoud`. Solve Out Loud has no server of its own,
  no account and no analytics.
- **Only prompts go out, through your own AI tool.** The interviewer, question generator and judge send
  text prompts to the tool you chose (Claude Code by default), which sends them to its provider under
  your account. Those prompts hold the interviewer's instructions, the question, what you said (as
  text), the chat so far, your drawing as text (its labels and what connects to what) or your code and
  its test results and, for the judge, the session's timing and a picture of the final canvas. Audio is
  never sent.
- **Your leadership stories stay with you.** They're about real people, so the story bank and your notes are kept
  like your recordings: in your browser's storage and in `~/SolveOutLoud` (`stories.json`). Your AI tool gets the
  text of what you say, as in every interview, so leave out real names. Your notes and the story bank are never
  sent to it. If you have scorecards pushed to git, a leadership round's holds only the scores and themes: no
  stories, quotes or written feedback. Deleting a round keeps its stories in the bank until you delete them there.
- **Your code runs on your computer.** Tests run with your own Java, through the local server, only when
  you press Run. Each run has limits on time, memory and output and can't see your environment variables.
  On a Mac it's also cut off from the network and your home folder. On Linux and Windows it isn't, so
  only run code you'd run in a terminal. The details are in
  [Running your code](ARCHITECTURE.md#running-your-code), and `"allowCodeRunning": false` in
  `solve-out-loud.config.json` turns it off for good.
- **You run it on your own plan, under that tool's terms.** Solve Out Loud only starts the tool's normal
  command; it never reads, copies or stores your login or tokens, and usage counts against your plan's
  limits. Judging one interview takes four calls to the judge's model: one to list what a strong answer
  covers, then three to score (three in all for a leadership round). It's meant for your own practice on your own computer: don't host it for
  others. Both [Anthropic](https://code.claude.com/docs/en/legal-and-compliance) and
  [OpenAI](https://learn.chatgpt.com/docs/app-server) rule that out for sign-ins with a plan.
- **Optional scorecards go only where you point them.** If you turn them on, a Markdown scorecard is
  committed and pushed, with your own git, to the repo you chose. It holds the feedback, including short
  quotes of what you said, so pick a private repo if that matters. Nothing else is pushed anywhere.
- **Scorecards on your phone stay on your Wi-Fi.** That's off until you switch it on. A phone on the same
  network can then read your scorecards after entering the code shown on your computer. It's plain http, so use
  it only on a network you trust.
- **What else is downloaded.** The first setup downloads packages (npm, pip) and the Whisper and Kokoro
  models. In use, the page loads Excalidraw's drawing fonts from a public CDN; those requests carry no
  interview content.
- **The separate web build is different.** Made with `npm run build:web`, it sends prompts to OpenRouter and audio to
  Google Gemini with your own keys. Everything above is about local mode, the default.
