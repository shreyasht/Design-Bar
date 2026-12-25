// The written rubric for low-level design interviews: you design the classes behind one front
// class, build them, and take one change to the requirements. Same shape and scale as the
// others: 3 meets the bar for the level, and the judge only sees the bar for your level.
// Tests can't tell a good design from a bad one, so most of the weight is on what they miss.

import type { RecordingSession } from "../../../entities/recording";
import type { TargetLevel } from "../../../entities/settings/model/types";
import { CODING_RUBRIC } from "./codingRubric";
import type { RubricArea } from "./rubric";

export const LOW_LEVEL_BARS: Record<TargetLevel, string> = {
  senior: `Senior Engineer bar: sensible classes, each with a clear job, reached with one hint at most. The core works, and the change goes in without a rewrite. They ask about scope first, can say why each class exists, and try their own scenarios.`,
  staff: `Lead / Staff Engineer bar: everything at Senior, without hints. The change touches one place, because they saw what was likely to vary and what wasn't. They name another design they turned down and why, and don't build for needs nobody has.`,
  "senior-staff": `Senior Staff Engineer bar: everything at Senior in the code itself; slower typing is fine. They say which parts will change over time and which won't, what must always stay true, also when two callers arrive at once, and how the design would be split, tested and handed over as it grows.`,
  em: `Engineering Manager bar: still writes working code. Clear classes and a working core count for more than patterns or completeness. A slower start or a hint is fine, and the change may be half built if they say exactly where the rest goes. They cut scope sensibly, explain the design plainly, and show the judgement they'd use reviewing it.`,
  "senior-em": `Senior Engineering Manager bar: the code can be lighter than for an Engineering Manager, but must be credible: a sound outline and a main path that works, or nearly does with a correct explanation of the rest. What they choose to build now, what they leave, and how clearly they explain both count most.`,
  director: `Director of Engineering bar: the code can be light, but the thinking must hold: a sound outline, the start of a main path, and a correct explanation of the rest. What they'd build now and what they'd leave, where the risk is, and how clearly they explain it count most.`,
};

const fromCoding = (name: string): RubricArea => {
  const area = CODING_RUBRIC.find((a) => a.name === name);
  if (!area) throw new Error(`No coding area called ${name}`);
  return area;
};

/** The clock's last question, about two people at once, was put to them. */
const wasAskedAboutTwoAtOnce = ({ interview }: RecordingSession) => Boolean(interview?.nudges.some((n) => n.startsWith("five-left")));

const askedThePartner = ({ events }: RecordingSession) => events.some((e) => e.action === "partner_asked");

export const LOW_LEVEL_RUBRIC: RubricArea[] = [
  {
    name: "Scope & Questions",
    covers: "Reading the brief, asking about what it leaves open, and deciding what to build first and what to leave out.",
    below: "1: starts typing without checking anything, or builds a different system. 2: asks a little, but misses a rule the brief makes plain, or adds features nobody asked for.",
    bar: {
      senior: "Asks about what would change the design, and says what they'll leave out.",
      staff: "Finds what the brief leaves open, settles it quickly, and names what's likely to change and what isn't.",
      "senior-staff": "Names the assumptions the design rests on and settles the ones that would change it.",
      em: "Restates the brief in plain words, asks at least one question that matters, and says what comes first.",
      "senior-em": "Restates the brief in plain words, and says what they'd build now, what they'd leave and why.",
      director: "Restates the brief in plain words, says what matters most to the people using it, and leaves out the rest with a reason.",
    },
    above: "4: ties what they leave out to the time they have. 5: also finds two rules in the brief that pull in different directions, and settles them.",
  },
  {
    name: "Classes & Responsibilities",
    covers:
      "Which classes there are and what each one is in charge of: whether every rule has one clear home, and data sits with the behaviour that uses it. Go by the final code and by what they said about it. More classes aren't better.",
    below:
      "1: one class does everything, or the classes have no clear jobs. 2: there are classes, but they only hold data while one of them does all the work, or the same rule lives in several places.",
    bar: {
      senior: "Each main class has one job you can say in a sentence, and each rule in the brief has one home.",
      staff: "Each class has one job, no rule is repeated, and nothing is there without a reason.",
      "senior-staff": "Each class has one job, and it's clear which of them hold the rules and which only hold them together.",
      em: "The main classes have clear jobs a team member could guess from their names. One that does a little too much is fine if they see it.",
      "senior-em": "A sound outline: the main classes and their jobs are right, even if not all of them are built.",
      director: "A sound outline: the main parts and what each is in charge of are right, even if few of them are built.",
    },
    above: "4: they say why a job belongs here and not there, for more than one class. 5: also weighs a different way to cut it, and says what would make them switch.",
  },
  {
    name: "Boundaries",
    covers:
      "What each class hides and what it shows, who may change what, and whether an interface, a parent class or a pattern earns its place. Naming a pattern earns nothing by itself, and neither does leaving one out.",
    below: "1: classes reach into each other's data everywhere. 2: some things are hidden, but state can be changed from outside, or layers and interfaces are there that nothing needs.",
    bar: {
      senior: "State is changed only by the class that owns it, and any interface has a reason they can give.",
      staff: "The parts that vary sit behind a boundary, the parts that don't are plain, and they can defend both.",
      "senior-staff": "Boundaries follow what changes for different reasons, and they say what each one protects.",
      em: "State has clear owners, and nothing is there only to show off a pattern.",
      "senior-em": "They can say who owns which state, and what they'd insist on in a review.",
      director: "They can say which part owns which state, and what goes wrong later if that isn't kept apart.",
    },
    above: "4: a caller can't misuse the main classes by accident. 5: also says what the boundary costs, and where they chose not to have one.",
  },
  {
    name: "Working Code",
    covers: "Whether the first requirements work. Go by the last test run before the change was given when there is one; otherwise trace the code.",
    below: "1: doesn't compile, or the main path doesn't work. 2: the main path works, but several rules in the brief don't.",
    bar: {
      senior: "Everything in the brief works, or all but a rare special case.",
      staff: "Everything in the brief works, with few failing runs on the way.",
      "senior-staff": "Everything in the brief works, or all but a rare special case.",
      em: "The main path and most rules work.",
      "senior-em": "The main path works, or is a small fix away that they described correctly.",
      director: "Part of the main path works, and they describe the rest correctly.",
    },
    above: "4: every test passes, well before the change. 5: also worked in steps, with something running early on.",
  },
  {
    name: "Taking the Change",
    covers:
      "How the design took the new requirement: how many places had to change, and whether they said so before typing. Compare the code before and after. Tests for the change failing right after it was given are expected.",
    below: "1: ignores it, or starts again from nothing. 2: gets it in by patching several places, or by adding special cases to code that had nothing to do with it.",
    bar: {
      senior: "Says what it touches first, and it goes in without a rewrite and works, or nearly.",
      staff: "It goes in at one place and works, and nothing else had to move.",
      "senior-staff": "Says which part of the design it tests, puts it in at one place, and says what kind of change would hurt more.",
      em: "Says exactly which parts it touches. Half built is fine if they say where the rest goes.",
      "senior-em": "Says exactly which parts it touches and how much work it is. It needn't be coded.",
      director: "Says which parts it touches, roughly how much work it is, and whether it's worth doing now. It needn't be coded.",
    },
    above: "4: tidies the design first so the change becomes easy, or shows it already was. 5: also says how the next change of this kind would go in without touching the code that uses it.",
    when: (_level, session) => Boolean(session.interview?.curveball),
  },
  fromCoding("Code Quality"),
  {
    name: "Testing",
    covers: "Checking their own design: walking a call through it, a main method or scenario of their own, picking the situations that could break it, and what they did when something failed.",
    below: "1: calls it done without checking, or changes things at random when a test fails. 2: only presses run.",
    bar: {
      senior: "Tries a scenario of their own beyond the given tests, and reads a failure before changing anything.",
      staff: "Picks scenarios that target the risky rules, and says why those.",
      "senior-staff": "Says what must always stay true, and tries something that would break it.",
      em: "Walks at least one call through the design, and thinks of one unusual situation themselves.",
      "senior-em": "Walks one call through the design, and says what else they'd want tested.",
      director: "Walks one call through the design, and says what they'd want proven before it ships.",
    },
    above: "4: finds a mistake of their own this way. 5: says how each class would be tested alone, and the design allows it.",
  },
  {
    name: "Two at Once",
    covers: "What happens when two people use it at the same moment. It's talked through, not coded.",
    below: "1: doesn't see a problem. 2: knows there's a problem but not where, or wants to lock everything without saying what that costs.",
    bar: {
      senior: "Points at the step that goes wrong in their own code, and makes checking and changing one step.",
      staff: "Points at the step that goes wrong, fixes it at the smallest place that works, and says what it costs.",
      "senior-staff": "Says what must stay true, which class guards it, and what changes if there's more than one server.",
      em: "Describes in plain words what would go wrong, and a fix that works.",
      "senior-em": "Describes in plain words what would go wrong and for whom, and how they'd have the team deal with it.",
      director: "Describes in plain words what would go wrong, for whom and how bad it would be, and what kind of fix they'd ask for.",
    },
    above: "4: compares two ways to fix it. 5: also says how they'd test for it.",
    when: (_level, session) => wasAskedAboutTwoAtOnce(session),
  },
  {
    name: "Directing the AI Partner",
    covers:
      "Guiding the AI partner that writes code for them: whether the thinking stays theirs, how clearly they say what they want and settle its questions, and whether they check what it wrote. How often they use it doesn't matter. Neither does clever wording.",
    below:
      "1: asks it for the design or the whole answer, more than once, or keeps code from it that they can't explain. 2: asks it for one decision that was theirs to make, or leaves it to guess when it asks, or never looks at what it wrote until a test fails.",
    bar: {
      senior: "Decides first, then says what goes in, what comes out and the rule. Answers its questions with a decision, and reads what it wrote before moving on.",
      staff: "Decides first, and hands over only what's quick to check. Can explain every line of it as their own.",
      "senior-staff": "Hands over typing, never a decision, and says how they know that what came back is right.",
      em: "The decisions are theirs, each request is clear enough for a new team member, and they check what it wrote as they'd review someone's work.",
      "senior-em": "The decisions are theirs, and they say what they'd hand to it, what they wouldn't, and how they'd check it.",
      director: "The decisions are theirs, and they say what they'd trust it with, what a person has to check, and why.",
    },
    above: "4: finds something wrong in what it wrote, or takes it out, and says why. 5: also says what they kept for themselves and why, or tries its code on the case most likely to break it.",
    when: (_level, session) => askedThePartner(session),
  },
  fromCoding("Communication"),
  fromCoding("Independence"),
  {
    name: "Pacing & Time Management",
    covers: "How the time was split between scope, outlining the classes, building, and the change. Time extensions count against them.",
    below: "1: nothing works when time runs out. 2: designs for so long that there's little time to build, or types from the start and has to turn back, or needed an extension.",
    bar: "Has the main classes named within about the first quarter, the core working with time left, and gets into the change if there was one.",
    above: "4: says how they'll use the time, and cuts something to keep to it. 5: also finishes the change with time to look back.",
  },
];
