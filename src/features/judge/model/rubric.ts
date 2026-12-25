// The written rubric. For every area: what it covers, what a 1 or 2 looks like,
// what "meets the bar" (3) looks like at each level, and what earns a 4 or 5.
// The judge only sees the bar for the level you're interviewing for.

import { isManagerLevel, type TargetLevel } from "../../../entities/settings/model/types";
import type { RecordingSession } from "../../../entities/recording";
import { isAgentQuestion } from "../../../shared/lib/agentQuestion";
import { isLowLevelDesign } from "../../../entities/coding";
import { CODING_RUBRIC } from "./codingRubric";
import { LEADERSHIP_RUBRIC } from "./leadershipRubric";
import { LOW_LEVEL_RUBRIC } from "./lowLevelRubric";

export type RubricArea = {
  name: string;
  covers: string;
  below: string;
  /** What a 3 looks like; one text when it's the same at every level. */
  bar: string | Partial<Record<TargetLevel, string>>;
  above: string;
  /** Areas that only some interviews are scored on. */
  when?: (level: TargetLevel, session: RecordingSession) => boolean;
};

export const LEVEL_BARS: Record<TargetLevel, string> = {
  senior: `Senior Engineer bar: a sound, working design with clear components and data flow, sensible estimates, correct use of common building blocks (caches, queues, replicas, partitioning), and solid depth on at least one critical component. They should name the main failure modes and basic monitoring. Strategic, org-level or cost trade-offs are a plus, not required.`,
  staff: `Lead / Staff Engineer bar: everything at Senior, plus they find the crux early, drive the conversation without prompting, weigh several real alternatives with clear reasons, and go deep on the hardest parts. They should cover reliability (SLOs, failure handling, graceful degradation), operability, cost and security without being asked, and explain how the design evolves over time.`,
  "senior-staff": `Senior Staff Engineer bar: everything at Staff, plus technical strategy. They frame the problem and its business constraints, make and defend big architectural bets, think about multi-region, data consistency and migration paths, platform reuse across teams, long-term evolution, cost at scale, and security/compliance. They lead through ambiguity and set direction rather than react to questions.`,
  em: `Engineering Manager bar: a sound design at roughly Senior Engineer technical depth, plus delivery and organisational judgment. They lead the discussion through ambiguous requirements, prioritise what matters, and make pragmatic calls: build vs buy, a phased rollout or MVP first, risk and how to reduce it, team ownership boundaries, operational readiness (on-call, monitoring, SLOs), and cost. Communication and structure matter a lot.`,
  "senior-em": `Senior Engineering Manager bar: everything at Engineering Manager, at a larger scale. They reason about multiple teams and services, ownership and interfaces between teams, sequencing and dependencies across a roadmap, staffing and risk trade-offs, build vs buy and vendor risk, reliability and incident processes, cost and compliance, and how they'd align stakeholders. Technical depth can be lighter than Staff but must be credible.`,
  director: `Director of Engineering bar: everything at Senior Engineering Manager, for a whole organisation. They tie the design to what the business gets for the money, say what they wouldn't build, shape teams around the system, and own budget, hiring, vendors and the biggest risks. They decide with incomplete information, know which decisions to hand over, and could explain the plan to executives. Technical depth can be light, but what they say must be right, and they must be able to tell a sound design from a weak one.`,
};

/** The problem is to build an AI agent. */
const isAgentProblem = (_level: TargetLevel, session: RecordingSession) => isAgentQuestion(session.question);
const isStaffPlus = (level: TargetLevel) => level === "staff" || level === "senior-staff";

export const RUBRIC: RubricArea[] = [
  {
    name: "Requirements & Scope",
    covers: "Functional and non-functional requirements, what's out of scope, and clearing up ambiguity before designing.",
    below: "1: starts designing with no requirements. 2: lists features only, or asks questions and then ignores the answers.",
    bar: {
      senior:
        "Names the few core features and at least two measurable targets (scale, latency, availability), asks some clarifying questions, and designs to the answers.",
      staff:
        "Names core features and measurable targets, says what's out of scope and why, and picks out the one or two requirements that will drive the design.",
      "senior-staff":
        "Frames the business goal behind the request, questions or reshapes at least one requirement, ranks conflicting goals, and separates what's needed now from later.",
      em: "Names core features and key targets, says what's out of scope, and ties priorities to users or the business instead of listing everything.",
      "senior-em":
        "Names core features and key targets, ties priorities to the business, and says what to build first, what can wait and who would need to agree.",
      director: "Ties the request to a business goal and what reaching it is worth, sets the few targets that matter, and says plainly what they wouldn't build.",
    },
    above: "4: the requirements visibly steer later choices. 5: also finds a requirement nobody had spelled out, and it changes the design.",
  },
  {
    name: "Problem Navigation",
    covers: "The order of the work, and finding the hardest part (the crux) early.",
    below: "1: jumps between topics and never reaches the hard part. 2: gets there only because the interviewer steers.",
    bar: {
      senior: "Moves in a sensible order from requirements to a design that works end to end, and names the hardest part, possibly after a prompt.",
      staff: "Names the crux early without being asked, and spends the most time on it.",
      "senior-staff": "Names the crux and the decisions that are hard to undo, and orders the discussion around them.",
      em: "Keeps a clear order, says what comes next, and reaches the riskiest part without getting lost in detail.",
      "senior-em": "Keeps a clear order, reaches the riskiest part, and deliberately covers low-risk parts in a sentence, saying why.",
      director: "Goes to the decisions that carry the most risk or money, covers the rest briefly, and says why in that order.",
    },
    above: "4: explains why they're taking things in this order. 5: re-plans smoothly when something new comes up.",
  },
  {
    name: "High-Level Architecture",
    covers: "The diagram and the walkthrough: components with clear jobs, and data flow that works end to end.",
    below:
      "1: the main request can't be served by what's drawn. 2: the pieces are there, but a main path is broken, missing from the diagram or contradicts what they said.",
    bar: {
      senior: "The main read and write paths can be followed from box to box, each box has one clear job, and nothing the core features need is missing.",
      staff: "The main paths can be followed, paths with different needs are separated (reads and writes, live and batch), and the boundaries between services are explained.",
      "senior-staff":
        "The main paths can be followed, boundaries would hold up as the system and its teams grow, each piece of data has one source of truth, and regions or migration are covered where the scale calls for it.",
      em: "The main paths can be followed end to end, and the boxes map to things a team could own. A simple design that meets the targets is enough.",
      "senior-em": "The main paths can be followed end to end, with clear service or team boundaries and the contracts between them.",
      director: "A simple design whose main paths can be followed end to end, divided the way teams could own it, with what to buy or reuse marked as such.",
    },
    above: "4: a colleague could explain the system from the diagram alone. 5: it's also simpler than most designs that meet the same targets.",
  },
  {
    name: "Tradeoffs & Reasoning",
    covers: "Alternatives considered, and why one won.",
    below: '1: states choices with no reason. 2: the reasons are generic ("it scales"), or come only when asked.',
    bar: {
      senior: "For at least two important choices, names a real alternative and why it lost, tied to this problem.",
      staff: "For most important choices, compares real alternatives without prompting and says what the pick costs.",
      "senior-staff": "Defends a few big bets with their costs, risks and what would change their mind, and separates choices that are easy to undo from ones that aren't.",
      em: "Gives a reason for each main choice, at least one of them about effort, time or running cost and not only technology.",
      "senior-em": "Gives a reason for each main choice, and weighs options across teams, vendors or the roadmap, saying what's given up.",
      director: "Weighs each big choice by cost, risk and time as well as technology, and says what's given up and what would change their mind.",
    },
    above: "4: backs trade-offs with numbers. 5: goes back on an earlier choice when the evidence changes.",
  },
  {
    name: "Deep Dives",
    covers: "Technical depth on the parts that matter most.",
    below: "1: stays at box level throughout. 2: goes deep only on an easy part, or the detail is wrong.",
    bar: {
      senior: "Explains one critical component down to how it works (data structures, keys, algorithm, what happens on failure) and gets it right.",
      staff: "Explains the hardest component down to how it works, including edge cases such as races, hot spots or partial failure, and covers a second one in part.",
      "senior-staff": "Goes deep where the risk is, shows they know how it fails at scale, and ties the detail back to the architecture.",
      em: "Explains one critical component at about Senior Engineer depth, clearly enough to challenge an engineer's proposal.",
      "senior-em": "Shows credible depth on one critical component: how it fails, and what they'd ask the team about it.",
      director: "Explains correctly, in plain terms, how the riskiest part works and how it fails, and names what they'd ask its owners.",
    },
    above: "4: holds up under follow-up questions. 5: raises a subtle problem without being asked, and solves it.",
  },
  {
    name: "Scalability",
    covers: "What breaks as load grows, and what they do about it.",
    below: "1: growth never comes up. 2: names caching or sharding without saying which load it solves.",
    bar: {
      senior: "Uses rough numbers to find what breaks first, and fixes it with a suitable technique.",
      staff: "Numbers drive the design, hot spots are covered, and they name the next bottleneck after the first fix.",
      "senior-staff": "Covers growth of 10x or more, across regions where it matters, with the cost and the point at which the design would have to change.",
      em: "Uses rough numbers, knows what breaks first, and plans when to invest in scaling instead of building it all on day one.",
      "senior-em": "Uses rough numbers, knows what breaks first, and covers capacity planning and what growth costs.",
      director: "Uses rough numbers, knows what breaks first, and says what growth costs in money and people and when to spend it.",
    },
    above: "4: shows the arithmetic. 5: says which limit is hit at which load.",
  },
  {
    name: "Data & API Design",
    covers: "The data model, the store, and the API.",
    below: "1: no data model or API. 2: names a database but not what's in it or how it's read.",
    bar: {
      senior: "Gives the main entities, keys and how they're read, a store that fits that, and the few core API calls with their inputs and outputs, including errors or duplicates.",
      staff: "Gives entities, keys and core API calls, the consistency each operation needs, and how repeats and later changes are handled.",
      "senior-staff": "Gives entities and core API calls, who owns which data across services, how long and where it's kept, and contracts other teams can rely on.",
      em: "Gives the main entities and core API calls, and a store picked for a reason that fits how the data is read.",
      "senior-em": "Gives the main entities and the contracts between services, and can explain how consistent the data has to be for the product.",
      director: "Names the main data and who owns it, the contracts between teams, and what must never be wrong or lost.",
    },
    above: "4: the model handles the awkward cases (duplicates, deletes, large items). 5: it also makes the hard query cheap.",
  },
  {
    name: "Communication",
    covers: "Reasoning out loud, structure, and listening.",
    below: "1: long silences, or can't be followed. 2: describes what's drawn but not why.",
    bar: {
      senior: "Talks through decisions as they make them, and answers the question that was asked.",
      staff: "Talks through decisions, signposts where they are, and checks at key points that the interviewer is following.",
      "senior-staff": "Adjusts the detail to the listener, and makes a hard trade-off plain in a sentence or two.",
      em: "Structured and brief, checks in at the right moments, takes pushback well, and could run this discussion with a team.",
      "senior-em": "Structured and brief, takes pushback well, and could tell the same story to executives and to engineers.",
      director: "Leads with the point, fits the detail to the listener, takes pushback well, and could tell executives the whole story in two minutes.",
    },
    above: "4: easy to follow without seeing the canvas. 5: also makes a hard idea simple with a good example or comparison.",
  },
  {
    name: "Pacing & Time Management",
    covers: "How the time was split across the phases against the planned length. Time extensions count against them.",
    below: "1: runs out of time before there's a complete design, or stops before half the planned time. 2: one phase swallows the interview, or they needed an extension.",
    bar: "Every phase gets some time, most goes to the design and the deep dive, and they finish within the planned length.",
    above: '4: manages the time out loud ("I\'ll give this five minutes"). 5: also leaves room for a real wrap-up.',
  },
  {
    name: "Reliability & Operations",
    covers: "Targets, failures, monitoring, and running the system.",
    below: '1: failure never comes up. 2: says "add replicas" without what users see when something fails.',
    bar: {
      senior: "Names the main failure modes on the critical path and how each is handled, plus basic metrics and alerts.",
      staff: "Sets an availability or latency target, covers partial failure and graceful degradation, and says how a change is rolled out and rolled back.",
      "senior-staff": "Sets targets, limits how far a failure can spread, and covers losing a region and how fast they'd recover.",
      em: "Covers the main failure modes, who is on call, which alerts matter, and how a bad release is rolled back.",
      "senior-em": "Covers the main failure modes, service levels across teams, how incidents are run and what happens after them.",
      director: "Sets the service level the business needs, says what an outage costs, and covers who responds, who's told and how repeats are prevented.",
    },
    above: "4: walks through one failure from start to recovery. 5: also shows how the design avoids a whole class of failures.",
  },
  {
    name: "Cost & Security",
    covers: "What drives the cost, cheaper options, and security and privacy.",
    below: "1: neither comes up. 2: only one does, in passing.",
    bar: {
      senior: "Mentions the biggest cost or a cheaper option, and covers sign-in and the obvious way the system could be abused.",
      staff: "Names the main cost drivers and a cheaper alternative, and covers access, abuse and protecting sensitive data without being asked.",
      "senior-staff": "Weighs cost at scale in a major choice, and covers threats, compliance and data protection where they apply.",
      em: "Ties cost to a decision (say, a managed service against building it), and covers access, abuse and sensitive data at a sensible level.",
      "senior-em": "Weighs cost against budget and vendor risk, covers access and sensitive data, and says who owns compliance.",
      director: "Sets the running cost against the budget and what the system brings in, and covers sensitive data, compliance and who answers for them.",
    },
    above: "4: puts rough numbers on cost or names a specific threat. 5: changes the design because of either.",
  },
  {
    name: "Ambiguity & Leadership",
    covers: "Driving the conversation, deciding with incomplete information, and how much they leaned on the interviewer's hints and nudges.",
    below: "1: waits to be told what to do. 2: needs several hints to move on.",
    bar: {
      senior: "Makes reasonable assumptions out loud and keeps going with a hint or two at most.",
      staff: "Drives the whole conversation, and turns vague asks into decisions.",
      "senior-staff": "Sets the direction: reframes the problem, decides with incomplete information, and says what they'd check first.",
      em: "Drives, sets priorities, makes practical calls with incomplete information, and checks in at the right moments.",
      "senior-em": "Drives, balances what different stakeholders want, makes practical calls, and says what they'd hand to others.",
      director: "Sets the direction, decides with incomplete information, and says which decisions they keep, which they hand over and what they'd check first.",
    },
    above: "4: needs no hints at all. 5: the interviewer could have stayed silent and still seen everything they needed.",
  },
  {
    name: "Adapting to the Curveball",
    covers: "How they handled the change the interviewer made partway through.",
    below: "1: ignores it or freezes. 2: patches the design without saying what breaks.",
    bar: "Says what the change breaks, adapts the design to fit, and names what that costs.",
    above: "4: separates what to do right now from the lasting fix. 5: the change is small because of an earlier choice, and they show why.",
    when: (_level, session) => Boolean(session.interview?.curveball),
  },
  {
    name: "Delivery & Org Judgment",
    covers: "Getting it built: phases, risk, build or buy, ownership, dependencies.",
    below: "1: never comes up. 2: says \"we'd do an MVP first\" without what's in it.",
    bar: {
      em: "Makes at least two concrete calls out of: what the first release holds, build or buy, the main risk and how to reduce it, who owns what.",
      "senior-em": "Puts the work in order across teams, with dependencies, staffing and risk, and makes one build-or-buy or vendor call with reasons.",
      director: "Shapes teams around the design, plans stages with a reason to go on or stop at each, and covers hiring, budget and one vendor or build-or-buy call with reasons.",
    },
    above: "4: ties the phases to what each one would prove. 5: also says what would make them stop or change the plan.",
    when: isManagerLevel,
  },
  {
    name: "Technical Strategy",
    covers: "Beyond this design: how it evolves, migration, reuse, and long-term bets.",
    below: "1: never comes up. 2: a vague \"we can extend it later\".",
    bar: {
      staff: "Explains how the design changes after launch, and covers one migration or reuse question.",
      "senior-staff": "Makes and defends a long-term bet: how the system evolves, how to get there from today, what other teams reuse, and what would change the plan.",
    },
    above: "4: compares two long-term paths. 5: shows which early choices keep the options open.",
    when: isStaffPlus,
  },
  {
    name: "Agent Loop & Tools",
    covers:
      "How the agent gets from request to result: who or what picks the next step, the tools it calls, what the model sees, what's remembered, and when a run ends.",
    below:
      '1: the agent is one box that "calls the model", and how it works never comes up. 2: names tools or memory, but not how a step is chosen, what a tool does or what ends a run.',
    bar: {
      senior: "Walks through one task step by step: what goes to the model, which tool runs, what comes back, and what ends the run, also when it's getting nowhere.",
      staff:
        "Walks through a task, says what's plain code and what the model decides and why, keeps what the model sees from growing without limit, and estimates the steps and time a task takes.",
      "senior-staff":
        "Decides how much freedom the agent gets and defends it against a fixed workflow, treats tools as contracts other teams rely on, and covers what happens when the model behind it changes.",
      em: "Walks through one task from request to result, says what the agent does and doesn't do in the first version, and what ends a run that's stuck.",
      "senior-em": "Explains how a task runs and ends, where something simpler than an agent would do, and who owns the tools it depends on.",
      director: "Explains in plain terms how a task runs and ends, where an agent is worth it over something simpler, and who owns the tools it uses.",
    },
    above:
      "4: follows a run that goes wrong, such as a failing tool or going in circles, to its end. 5: makes it simpler or safer by taking a decision away from the model, and says why.",
    when: isAgentProblem,
  },
  {
    name: "Agent Safety & Evaluation",
    covers:
      "What the agent may do and on whose behalf, text it reads that tries to steer it, what a person approves, and how they'd know it works: tests before a change, measures and traces after.",
    below:
      '1: trusts the model to behave, and quality never comes up. 2: says "add guardrails", "a human checks it" or "we\'d monitor it" without what, when or how.',
    bar: {
      senior:
        "Limits what the agent can reach outside of its instructions, sees that text it reads can carry orders, has a person approve what can't be undone, and tests it on known tasks.",
      staff:
        "Covers without prompting what a misled agent could do at worst, access per user and per tool, which actions need approval and why those, tests that run on every change, and a trace that explains a bad run.",
      "senior-staff":
        "Ties the agent's freedom to risk, limits the worst case by design and not by wording, says what evidence would let it do more, and what has to be provable afterwards.",
      em: "Says which actions need a person and why, limits what the agent can reach, sees that text it reads can mislead it, and names the measure of quality that decides whether to launch or widen it.",
      "senior-em":
        "Ties what the agent may do alone to risk, says who approves and who answers for its mistakes, covers access and misleading text, and names the measure that decides each next stage.",
      director: "Decides what the agent may do alone from what a mistake would cost, says who answers for it, covers access and misleading text, and names the measure that decides whether to widen, hold or stop it.",
    },
    above: "4: follows one attack or one wrong action through the design and shows where it stops. 5: also says what their tests would miss, and how they'd find out.",
    when: isAgentProblem,
  },
];

/** The areas this interview is scored on, in order. */
export function rubricFor(level: TargetLevel, session: RecordingSession): RubricArea[] {
  if (session.interview?.leadership) return LEADERSHIP_RUBRIC;
  const rubric = isLowLevelDesign(session.coding) ? LOW_LEVEL_RUBRIC : session.coding ? CODING_RUBRIC : RUBRIC;
  return rubric.filter((a) => !a.when || a.when(level, session));
}

export function barFor(area: RubricArea, level: TargetLevel): string {
  return typeof area.bar === "string" ? area.bar : area.bar[level] ?? "";
}
