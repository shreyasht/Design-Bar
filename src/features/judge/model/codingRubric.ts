// The written rubric for coding interviews. Same shape and scale as the system
// design one (rubric.ts): 3 meets the bar for the level, and the judge only sees
// the bar for the level you're interviewing for.

import { allPassed, type CodeRun } from "../../../entities/coding";
import type { RecordingSession } from "../../../entities/recording";
import type { TargetLevel } from "../../../entities/settings/model/types";
import type { RubricArea } from "./rubric";

export const CODING_LEVEL_BARS: Record<TargetLevel, string> = {
  senior: `Senior Engineer bar: solves the problem with an efficient approach and little help, in clean, working code. They clarify first, compare approaches, state time and memory cost correctly, and test their own code, including the unusual inputs.`,
  staff: `Lead / Staff Engineer bar: everything at Senior, with room to spare. They see the shape of the problem quickly, justify the approach against real alternatives, write code others would want to maintain, find their own mistakes before running anything, and handle the follow-up without starting over.`,
  "senior-staff": `Senior Staff Engineer bar: everything at Senior in the code itself; a slower pace at the keyboard is fine. They reason precisely about correctness and cost, name the assumptions the solution rests on, and connect it to how it would be used, tested and changed in a real system.`,
  em: `Engineering Manager bar: still writes working code. A clear, correct solution counts for more than the cleverest one, and a slower start or one hint is fine. They structure the problem, explain it plainly, know what their solution costs, test it sensibly, and show the judgement they'd use reviewing someone else's code.`,
  "senior-em": `Senior Engineering Manager bar: the coding can be lighter than for an Engineering Manager, but must be credible: a working solution, or a nearly working one with a correct, clear explanation of the rest. Structure, communication, a true account of the cost, and sound judgement about testing and trade-offs matter most.`,
  director: `Director of Engineering bar: nobody expects fast coding. They can still read and write simple code: a workable approach, and code that handles the ordinary cases or comes close, with a correct account of what's missing. A clear explanation, a true sense of the cost, and sound judgement about quality and risk count most.`,
};

const runs = (session: RecordingSession): CodeRun[] => session.events.flatMap((e) => (e.action === "code_run" && e.run ? [e.run] : []));

/** Something failed on the way, so there was something to debug. */
const hadTrouble = (session: RecordingSession) => runs(session).some((r) => r.status !== "ok" || !allPassed(r));

export const CODING_RUBRIC: RubricArea[] = [
  {
    name: "Understanding the Question",
    covers: "Restating the question, asking about what's unclear, and pinning down inputs, limits and special cases before coding.",
    below: "1: starts coding without checking anything, or solves a different question. 2: asks a little, but misses something the question or the interviewer made plain.",
    bar: {
      senior: "Restates the question correctly, asks about the inputs that matter, and has the limits in mind when choosing an approach.",
      staff: "Restates the question, finds the special cases without prompting, and uses the limits to rule approaches in or out.",
      "senior-staff": "Restates the question, names the assumptions it rests on, and settles the ones that would change the solution.",
      em: "Restates the question in plain words and asks at least one question that matters before coding.",
      "senior-em": "Restates the question in plain words and checks the main assumption before coding.",
      director: "Restates the question in plain words, and says what matters most in it before coding.",
    },
    above: "4: works a small example by hand to check the understanding. 5: finds a case the question doesn't settle, and settles it.",
  },
  {
    name: "Approach & Algorithm",
    covers: "Finding a way to solve it that fits the limits, and why this one.",
    below: "1: no workable approach. 2: only a slow approach where the limits call for a better one, or a good one named without saying why it works.",
    bar: {
      senior: "Gets to an approach fast enough for the limits with a hint at most, and explains why it works and what a simpler one would cost.",
      staff: "Gets to an efficient approach without hints, and compares it with at least one real alternative.",
      "senior-staff": "Gets to an efficient approach, argues that it's correct, and says what would make them choose differently.",
      em: "Gets to a working approach, says what the simplest one costs, and reaches a better one with a hint or two if the limits need it.",
      "senior-em": "Explains a working approach clearly and knows whether it's fast enough, even if they needed help to improve it.",
      director: "Explains a working approach in plain words, even if they needed help to get there, and knows whether it would be too slow.",
    },
    above: "4: goes from the simple approach to the better one by naming what the simple one repeats. 5: also proves or argues convincingly that it's right.",
  },
  {
    name: "Correctness",
    covers: "Whether the final code does what the question asks. Go by the test results when there are any; otherwise trace the code.",
    below: "1: doesn't compile, or fails the ordinary cases. 2: handles the ordinary cases but fails several others.",
    bar: {
      senior: "The final code compiles and passes everything, or all but a rare special case.",
      staff: "The final code passes everything, and mostly did at the first try.",
      "senior-staff": "The final code passes everything, or all but a rare special case.",
      em: "The final code compiles and handles the ordinary cases and most special ones. Running out of time on the largest input alone still counts.",
      "senior-em": "The final code handles the ordinary cases, or is a small fix away that they described correctly.",
      director: "The final code handles the ordinary cases, or comes close and they say correctly what's missing.",
    },
    above: "4: passes everything, large inputs included. 5: did so without a failing run.",
  },
  {
    name: "Code Quality",
    covers: "Names, structure, use of the language, and how easy the code is to read and change.",
    below: "1: hard to follow even with an explanation. 2: works through repetition, unclear names or leftover code.",
    bar: {
      senior: "Clear names, a sensible structure, the right standard library types, and nothing left over.",
      staff: "Reads well without comments, splits out what deserves a name, and has no needless special cases.",
      "senior-staff": "Reads well, and the parts most likely to change are easy to find.",
      em: "Code a team member could review without questions: clear names and straightforward steps.",
      "senior-em": "Readable code with sensible names. Small language slips don't count against them.",
      director: "Code someone else can follow. Language slips don't count against them.",
    },
    above: "4: they tidy up while going along and say why. 5: it would pass a strict code review as it stands.",
  },
  {
    name: "Time & Memory Cost",
    covers: "Saying what the solution costs, correctly, and why.",
    below: "1: never comes up, or is wrong and stays wrong. 2: named only when asked, or without a reason.",
    bar: {
      senior: "States time and memory cost of the final code correctly and says where each comes from.",
      staff: "States both correctly without being asked, for the alternatives too.",
      "senior-staff": "States both correctly, and says what dominates in practice.",
      em: "States the time cost correctly, and the memory cost when asked.",
      "senior-em": "Gives the right idea of how it grows with the input, and what the slow part is.",
      director: "Knows whether it gets slow as the input grows, and which part is to blame.",
    },
    above: "4: ties the cost to the limits in the question. 5: also covers what the notation hides, such as constant factors or worst cases of library calls.",
  },
  {
    name: "Testing & Edge Cases",
    covers: "Checking their own work: walking through examples, choosing inputs that could break it, and running it if that was allowed.",
    below: "1: calls it done without checking. 2: only runs the examples it was given.",
    bar: {
      senior: "Walks through the code or tries their own inputs, including at least two unusual ones, before calling it done.",
      staff: "Picks inputs that target the risky parts of their own code, and says why.",
      "senior-staff": "Says which properties must always hold, and picks inputs that would break them.",
      em: "Checks the code with an example and thinks of at least one unusual input themselves.",
      "senior-em": "Checks the code with an example, and says what else they'd want tested.",
      director: "Walks through one example, and says what they'd expect a team to test before it ships.",
    },
    above: "4: finds a mistake of their own this way. 5: says how they'd turn it into lasting tests.",
  },
  {
    name: "Debugging",
    covers: "What they did when something failed: a compiler message, a wrong answer, a crash.",
    below: "1: changes things at random, or gives up. 2: gets there by trial and error, or with the interviewer's help.",
    bar: "Reads the message or the wrong answer, works out the cause, and fixes that rather than the symptom.",
    above: "4: says what they expect to see before running again. 5: also checks for the same mistake elsewhere.",
    when: (_level, session) => hadTrouble(session),
  },
  {
    name: "Communication",
    covers: "Thinking aloud, explaining the code, and listening.",
    below: "1: long silences with no sign of what they're doing. 2: describes what they type but not why.",
    bar: {
      senior: "Says what they're about to do and why, and answers the question that was asked.",
      staff: "Keeps the interviewer with them throughout, and says when they change course and why.",
      "senior-staff": "Makes a hard step plain in a sentence or two.",
      em: "Structured and plain: says the plan before coding, narrates the main steps, and takes questions well.",
      "senior-em": "Structured and plain, and could explain the solution to someone who doesn't code.",
      director: "Structured and plain, and could explain the solution and its limits to someone who doesn't code.",
    },
    above: "4: easy to follow without seeing the screen. 5: also turns a hard idea into a simple picture or example. Quiet stretches of focused typing are normal and don't count against them.",
  },
  {
    name: "Independence",
    covers: "How far they got on their own, against the interviewer's hints and nudges.",
    below: "1: needs to be led through it. 2: needs several hints, or repeats a mistake after a hint.",
    bar: {
      senior: "Needs one hint at most, and makes good use of it.",
      staff: "Needs no hints on the main solution.",
      "senior-staff": "Needs one hint at most, and drives the conversation.",
      em: "Needs a hint or two at most, and moves on by themselves after each.",
      "senior-em": "Needs a few hints at most, and picks up the reasoning quickly.",
      director: "Makes good use of a few hints, and says openly what they don't know.",
    },
    above: "4: no hints at all. 5: raises the interviewer's next question before it's asked.",
  },
  {
    name: "Pacing & Time Management",
    covers: "How the time was split between understanding, planning, coding and checking. Time extensions count against them.",
    below: "1: no working code when time runs out. 2: starts coding far too late or far too early, or needed an extension.",
    bar: "Agrees on an approach in the first third, has code that works in time, and leaves some time to check it.",
    above: "4: says how they'll use the time. 5: also has time for a follow-up.",
  },
  {
    name: "Handling the Follow-up",
    covers: "How they took the change the interviewer made to the question at the end.",
    below: "1: ignores it or freezes. 2: starts again from nothing, or gives an answer that doesn't meet the change.",
    bar: "Says what the change breaks, which parts of the solution still hold, and how they'd adapt the rest. Describing it is enough; it needn't be coded.",
    above: "4: also says what the new version costs. 5: gives two ways and says when each fits.",
    when: (_level, session) => Boolean(session.interview?.curveball),
  },
];
