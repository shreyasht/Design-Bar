# What Solve Out Loud does

The short version is in the [README](../README.md). This is the full list.

There are four kinds of interview: **system design**, on an [Excalidraw](https://excalidraw.com) canvas,
**coding**, where you solve a problem in Java in a real editor and run it against tests while Hobbs, the
interviewer, follows along, **low-level design**, where you decide which classes a small system needs
and build them, and a **leadership round**, where you tell Hobbs about things that really happened at work. When you stop, a judge scores the session against the level you're interviewing
for (Senior, Lead / Staff, Senior Staff, Engineering Manager, Senior EM or Director), gives a hire verdict, and tells you what
went well, what went wrong and how to improve.

The AI is **[Claude Code](https://code.claude.com)**, signed in with your own Claude plan, or **[Codex](https://learn.chatgpt.com/docs/codex/cli)**, signed in with your own ChatGPT plan.
**Whisper** turns your speech into text and **Kokoro** gives Hobbs a natural voice, both on your computer.

- **A realistic interviewer.** Hobbs stays in character, never hands you the design, asks follow-ups,
  pushes back on trade-offs, and gives small, graduated hints only when you're stuck.
- **One button starts it.** Read the problem, then press **Start interview**. Hobbs welcomes you, says the problem and
  listens; there's no way to start him before that, and he stops when you stop. Pausing the interview pauses him too.
- **Room to work.** Under the canvas or the code you see what Hobbs said last. The full transcript is a drawer you can
  open, the list of interviews folds away when you start, and in coding you can fold the problem away too.
- **Hands-free voice.** Just talk: your mic stays open, a two-second pause
  ends your turn (trailing off on "um" or "and" keeps him listening), and Hobbs answers in a natural
  voice. He prepares his reply while you pause, and starts over if you go on. Talk over him and he stops. Say "let me think" and he gives you quiet time, checking in once after two minutes; stay silent
  after a question and he asks it once more in other words. All three timings are in Settings. A pill on the canvas shows listening, thinking, speaking
  or muted. Push-to-talk and typing still work.
- **He watches your canvas.** Hobbs reads your diagram as you draw (which box connects to which), so
  his questions fit it. If the drawing contradicts what you said, or you change direction without saying
  why, he asks about it, without hinting at what's missing. At most four times an interview, never while
  you're talking or thinking, and you can turn it off in Settings.
- **Coding interviews.** Pick one of 30 problems written for Solve Out Loud, or paste your own question and
  the AI sets up starter code and tests for it. Talk it through with Hobbs as you would with a person:
  clarify the question, explain your approach, write it, test it, say what it costs. He sees your code
  and your test runs, asks about what you're doing, and never points at a bug or names the trick.
  Running tests can be switched off, for companies that don't allow it. Your code is judged with
  [its own rubric](../src/features/judge/model/codingRubric.ts), from the finished code, how it came about,
  every test run and what you said. Scores for each kind of interview are kept apart.
- **Low-level design interviews.** You get a brief and one front class, and decide on every class behind it.
  You build it in Java and run it against tests, or with a main method of your own. Partway through, Hobbs
  gives you a change to the requirements, with new tests, and you build that too. He never suggests a class
  or a pattern. Since tests can't tell a good design from a bad one,
  [the rubric](../src/features/judge/model/lowLevelRubric.ts) looks at what each class is in charge of, who
  may change what, and how many places the change touched. There are five problems: Parking Lot, Vending Machine, Library, Request Quota and Elevators.
- **An AI partner that doesn't do the thinking.** As in the AI-assisted rounds some companies run now, you
  have an AI in the editor in low-level design interviews. It writes code only as you guide it: if you leave
  something open, it asks before it writes. What it writes goes into your code with an Undo button, and if you
  changed those lines meanwhile it leaves them alone. It won't choose your classes, solve the problem or tell
  you if you're right. It always runs on the smallest model your plan has (Haiku with Claude Code, Luna with
  Codex). Hobbs sees which lines are the partner's and asks about them, and the scorecard says how well you
  guided it and checked its work. Not using it costs nothing, and you can turn it off.
- **Leadership rounds.** Pick one of twelve themes, such as conflict, a low performer, a failure or saying no,
  for 20 minutes on that theme, or get a surprise round over four of them. Levels run from Lead / Staff to
  Director, and the questions fit whether you manage people. Hobbs asks for something that really happened and
  digs in: what did *you* do, how did you know, what would you do differently? He never suggests a better answer.
  There's nothing to draw or write, only a place for notes that nobody else sees.
  [The rubric](../src/features/judge/model/leadershipRubric.ts) looks at your part in the story, your judgment, how
  you treat people, the result, and whether it held up. The judge never makes up a detail for you: where a fact is
  missing it leaves a blank.
- **A story bank.** After a round is scored, your stories are kept by theme, in your own words, with what to fix.
  You can edit them and write down ones of your own, and you see which themes have no story yet.
- **An interview clock.** 45 minutes by default, with pacing nudges near the end and up to two
  45-minute extensions (which the judge notices).
- **A curveball.** Halfway through, Hobbs changes something that matters: 10x traffic, a region outage,
  a new compliance rule, a cost cut. In a coding interview it's a follow-up, once your solution works,
  and in low-level design a change you build.
- **Judging you can check.** The judge reads everything you said and drew, and scores 12 or more areas
  against a [written rubric](../src/features/judge/model/rubric.ts) for your target level, where 3 means
  "meets the bar". Every score comes with quotes and the time you said them, and the app checks that each
  quote is really in the recording. It judges three times and takes the middle score, so one odd run
  can't swing it.
- **Feedback you can use.** What went well, what went wrong, what to do instead and what you could have
  said, with the three most useful fixes first. Each comes with free articles on that topic from a
  hand-picked list ([system design](../src/features/judge/model/reading-list.json),
  [AI agents](../src/features/judge/model/agent-reading-list.json),
  [coding](../src/features/judge/model/coding-reading-list.json),
  [low-level design](../src/features/judge/model/low-level-reading-list.json),
  [leadership](../src/features/judge/model/leadership-reading-list.json)), and you see how your answer compares
  with what a strong one covers.
- **A page of numbered problems.** 32 system design problems with a search: 24 well-known ones (URL
  shortener, ticket booking, collaborative editor, message queue and more) and eight about AI agents. Or
  have a new one written for you.
- **Your level, asked first.** Before each interview you pick the level it's for. Hobbs asks what matters
  there, from how the parts work for a Senior Engineer to cost, risk and what not to build for a Director,
  and the judge scores you against that level.
- **A different interviewer each time.** After the level you pick who interviews you: a warm Hobbs, a rushed
  one who watches the clock, a skeptical one who doubts every choice, a quiet one who gives little back, or a
  surprise, which is what you get if you just press Enter. He plays that part through the whole interview, in
  all four kinds, and asks and hints by the same rules. The judge isn't told who you got, and your scorecard says.
- **Problems about building AI agents.** Eight of them, found by searching for "agents": a support
  agent, a coding agent, a research agent, an inbox agent, an on-call agent, a data analyst, a phone booking
  agent and a platform for running agents. Pick the "AI Agents" domain to have a new one written. Hobbs asks
  what matters for agents, such as what the agent may do, what ends a run, how you'd know it works and what
  happens when a page it reads tries to steer it. The judge adds two areas for that and scores the others as usual.
- **Your choice of AI.** Claude Code by default, or Codex, with separate models for the interviewer and the judge.
- **A home page with only the problems.** Your scores and past interviews are a click away, on pages of their own.
- **Scores.** Your overall score over time, and each area's scores with the weakest first.
- **Past interviews.** Every interview, named after its question, with status, score and verdict. Click a finished
  one for its full scorecard, with the question and your answer one click further, or an unfinished one to go on.
- **Scorecards on your phone.** Switch it on in Settings and read them on a phone on the same Wi-Fi.
  It's off by default, read-only, and needs a code shown on your computer.
- **Nothing gets lost.** Sessions save continuously: after a refresh or crash you can resume where you
  stopped, and the browser's Back button asks before it leaves a running interview. Everything is also mirrored
  as plain files to `~/SolveOutLoud`, and can be restored from there.
- **Optional scorecards in git.** After each session, a Markdown scorecard can be committed and pushed
  to a notes repo of yours, using your own git.
