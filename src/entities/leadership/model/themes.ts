// The twelve themes of a leadership round. The questions are written for this app: don't copy
// a company's question list or the wording of its principles, and don't name a company.

import type { TargetLevel } from "../../settings/model/types";

/** Whose job the question is about: someone who leads without managing, a manager, or a manager of managers. */
type Role = "lead" | "manager" | "director";

export type Theme = {
  id: ThemeId;
  title: string;
  /** One line on its card. */
  about: string;
  group: ThemeGroup;
  /** One of the four to prepare first. */
  first?: boolean;
  /** What Hobbs may open with. */
  questions: Record<Role, string[]>;
  /** What he digs into, on top of what he asks about every story. */
  dig: string;
  /** What a strong answer has, for you and for the judge. */
  strong: string[];
};

export const THEME_GROUPS = ["Your people", "Working with others", "Getting it done"] as const;
export type ThemeGroup = (typeof THEME_GROUPS)[number];

const THEME_IDS = [
  "low-performer",
  "letting-go",
  "hiring",
  "growing-people",
  "conflict",
  "influence",
  "managing-up",
  "saying-no",
  "delivery",
  "failure",
  "leading-change",
  "unpopular-call",
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEMES: Theme[] = [
  {
    id: "low-performer",
    title: "Low performer",
    about: "Someone wasn't doing the job, and you dealt with it",
    group: "Your people",
    first: true,
    questions: {
      lead: [
        "Tell me about someone on a project you led who wasn't keeping up. You weren't their manager, so what did you do?",
        "Think of a teammate whose work kept needing to be redone. How did you handle that?",
      ],
      manager: [
        "Tell me about someone in your team who wasn't doing the job. How did you find out, and what did you do?",
        "Think of a person you managed who had been good and then slipped. Take me through what happened.",
      ],
      director: [
        "Tell me about a manager reporting to you whose team wasn't doing well. What did you do about the manager?",
        "Think of a time one of your managers put off dealing with a weak performer. How did you handle that?",
      ],
    },
    dig: "how they first noticed, what exactly they said to the person and how the person took it, what they agreed and by when, what help the person got, what the rest of the team saw",
    strong: [
      "Says what was missing in the work with an example, not that the person was bad or lazy.",
      "Told the person early and plainly, and asked what was behind it.",
      "Set a clear goal with a date, helped, and says how it ended, also if it ended badly.",
    ],
  },
  {
    id: "letting-go",
    title: "Letting someone go",
    about: "Someone had to leave, and you made or carried the decision",
    group: "Your people",
    questions: {
      lead: [
        "Tell me about a time you had to say that someone shouldn't stay on a project you were leading.",
        "Have you ever been asked whether someone should stay in the team? Tell me what you said, and what you based it on.",
      ],
      manager: [
        "Tell me about a time you had to let someone go. How did you get to that decision?",
        "Think of someone who left because you decided it wasn't working. Take me through the last few weeks.",
      ],
      director: [
        "Tell me about a manager or senior leader you had to let go. How did you decide, and what came after?",
        "Think of a time you had to reduce a team. How did you decide who, and how did people hear about it?",
      ],
    },
    dig: "what they had tried before, whether the person was surprised, who else they involved, how the conversation went, what they told the team, what they'd do earlier next time",
    strong: [
      "Shows it wasn't a surprise: the person knew what was wrong and had a fair chance.",
      "Talks about the person with respect, and leaves out details that aren't theirs to share.",
      "Says what happened to the team and the work afterwards.",
    ],
  },
  {
    id: "hiring",
    title: "Hiring",
    about: "Finding good people, and telling them apart",
    group: "Your people",
    questions: {
      lead: [
        "Tell me about a candidate you argued for or against. What did you see that others didn't?",
        "Think of a time you helped build up a team by interviewing. What did you change about how it was done?",
      ],
      manager: [
        "Tell me about a hire you're proud of. How did you find them, and how did you know?",
        "Tell me about a hire that didn't work out. What did you miss?",
      ],
      director: [
        "Tell me about a time you had to grow an organization quickly. How did you keep the bar where you wanted it?",
        "Think of a leader you hired. What were you looking for, and how did it turn out?",
      ],
    },
    dig: "what the team really needed, what they asked or tested and why, a doubt they had and what they did with it, how the person did after a few months, what they changed in how they hire",
    strong: [
      "Starts from what the team needed, not from a job title.",
      "Says what evidence decided it, not that they had a good feeling.",
      "Says how the person did later, and what that taught them about hiring.",
    ],
  },
  {
    id: "growing-people",
    title: "Growing people",
    about: "Someone got better at their job because of you",
    group: "Your people",
    questions: {
      lead: [
        "Tell me about someone you mentored. What could they do at the end that they couldn't at the start?",
        "Think of a piece of work you gave away so someone else could learn from it. How did that go?",
      ],
      manager: [
        "Tell me about someone you helped get promoted. What did you do, and what did they do?",
        "Think of someone in your team who was good but stuck. How did you help them move?",
      ],
      director: [
        "Tell me about an engineer you helped become a manager, or a manager who grew under you. What did you do for them?",
        "Think of a time you needed someone to be ready to take over from a leader. How did you get them there?",
      ],
    },
    dig: "how they knew what the person wanted and needed, what they gave them to do, how much they stepped in, a moment it went wrong, how they can tell it was growth",
    strong: [
      "Knows what this person wanted, and what exactly held them back.",
      "Gave them real work with some risk in it, and says when they stepped in and when they didn't.",
      "Shows the change with something the person did later on their own.",
    ],
  },
  {
    id: "conflict",
    title: "Conflict",
    about: "You and someone at work wanted different things",
    group: "Working with others",
    first: true,
    questions: {
      lead: [
        "Tell me about a disagreement with another engineer that got in the way of the work. How did it go?",
        "Think of someone at work you found hard to work with. What did you do about it?",
      ],
      manager: [
        "Tell me about two people in your team who couldn't work together. What did you do?",
        "Tell me about a serious disagreement you had with someone outside your team, such as a product manager. How did it end?",
      ],
      director: [
        "Tell me about two of your teams that were pulling in different directions. How did you sort it out?",
        "Think of a disagreement you had with another leader at your level. How did it end, and what was left of it afterwards?",
      ],
    },
    dig: "what the other person wanted and why it made sense to them, what was said in the hardest conversation, what they gave up, how the two of them work together now",
    strong: [
      "Explains the other side so fairly that the other person would agree with it.",
      "Went and talked to the person, instead of around them.",
      "Says how it was settled, what they gave up, and how things were between them afterwards.",
    ],
  },
  {
    id: "influence",
    title: "Influence without authority",
    about: "You got people to do something you couldn't order",
    group: "Working with others",
    first: true,
    questions: {
      lead: [
        "Tell me about a time you got other teams to adopt something, without being able to tell them to.",
        "Think of an idea of yours that people didn't want at first. How did you bring them around?",
      ],
      manager: [
        "Tell me about a time you needed something from a team that didn't report to you, and it wasn't on their list.",
        "Think of a change you wanted beyond your own team. How did you get people behind it?",
      ],
      director: [
        "Tell me about a decision you needed from people above you or beside you, where you couldn't decide alone.",
        "Think of a time you got the whole company to do something differently, starting from your own part of it.",
      ],
    },
    dig: "who had to agree and what each of them cared about, who was against it and what they did about that, what they tried that didn't work, what they changed in their own idea",
    strong: [
      "Names who had to be convinced and what each of them cared about.",
      "Used evidence, a small trial or help with the work, not the boss.",
      "Says what they changed in their own plan because of what they heard.",
    ],
  },
  {
    id: "managing-up",
    title: "Managing up",
    about: "You told your boss something they didn't want to hear",
    group: "Working with others",
    questions: {
      lead: [
        "Tell me about a time you disagreed with your manager about something that mattered. What did you do?",
        "Think of bad news you had to bring to someone above you. How did you do it?",
      ],
      manager: [
        "Tell me about a time you pushed back on your own boss. What was at stake?",
        "Think of a time your boss asked for something you knew your team couldn't do. How did you handle it?",
      ],
      director: [
        "Tell me about a time you told an executive something they didn't want to hear.",
        "Think of a decision from above that you thought was wrong, and that you had to carry out. What did you do?",
      ],
    },
    dig: "when they raised it and how, what they brought besides the problem, what the boss answered, what they told their own team, what they did once it was decided",
    strong: [
      "Raised it early and directly, with facts and a way forward.",
      "Understood what their boss was worried about.",
      "Once it was decided, stood behind it in front of the team, or says exactly why not.",
    ],
  },
  {
    id: "saying-no",
    title: "Saying no",
    about: "You chose what not to do, and someone was unhappy",
    group: "Working with others",
    questions: {
      lead: [
        "Tell me about a time you talked people out of building something.",
        "Think of a request you turned down that came from someone important. How did you do that?",
      ],
      manager: [
        "Tell me about something your team stopped doing, or never started, because of you.",
        "Think of a time you had more to do than your team could handle. What did you drop, and who did you have to tell?",
      ],
      director: [
        "Tell me about a project you stopped although people had put a lot into it.",
        "Think of the hardest thing you've left off a plan. How did you choose, and who fought for it?",
      ],
    },
    dig: "how they compared the options, who was unhappy and what they told them, what it cost to say no, whether they were proved right",
    strong: [
      "Says what they compared and what saying yes would have cost.",
      "Told the person themselves, with the reason and something they could do instead.",
      "Looks back honestly at whether it was the right call.",
    ],
  },
  {
    id: "delivery",
    title: "Delivery",
    about: "You got something hard finished",
    group: "Getting it done",
    questions: {
      lead: [
        "Tell me about the hardest project you've led from start to finish. Where was it most at risk?",
        "Think of a project that was late when you noticed it. What did you do?",
      ],
      manager: [
        "Tell me about a delivery your team was at real risk of missing. What did you do?",
        "Think of a project with a fixed date and too much in it. How did you get it out?",
      ],
      director: [
        "Tell me about something big that took several of your teams to deliver. How did you know it was on track?",
        "Think of a commitment you'd made to the business that was slipping. What did you do?",
      ],
    },
    dig: "when they first knew it was at risk and from what, what they cut or moved and who agreed, what they did themselves and what they left to the team, what it was like for the people",
    strong: [
      "Says how they saw the risk coming, and what they did that same week.",
      "Cut or moved something on purpose, and told the people it affected.",
      "Gives the outcome as it was: the date, what shipped and what didn't, and what it did for users.",
    ],
  },
  {
    id: "failure",
    title: "Failure",
    about: "Something went wrong, and it was yours",
    group: "Getting it done",
    first: true,
    questions: {
      lead: [
        "Tell me about a technical decision of yours that turned out wrong. How did you find out?",
        "Think of something that broke because of you. What happened next?",
      ],
      manager: [
        "Tell me about a mistake you made as a manager. Who paid for it?",
        "Think of a project of yours that failed. What was your part in that?",
      ],
      director: [
        "Tell me about a big decision of yours that turned out wrong. When did you know, and what did you do?",
        "Think of something in your organization that went badly wrong on your watch. What was your part in it?",
      ],
    },
    dig: "which decision of theirs led to it, what they knew at the time, who they told and when, what they do differently now and an example of it",
    strong: [
      "Picks a real failure that cost something, not a strength in disguise.",
      "Says which part was theirs, without blaming others.",
      "Says what they do differently now, with a later time they did it.",
    ],
  },
  {
    id: "leading-change",
    title: "Leading change",
    about: "A re-org, a new direction or a lost project",
    group: "Getting it done",
    questions: {
      lead: [
        "Tell me about a big change in how your team worked that you helped bring about.",
        "Think of a time the work you'd been leading was cancelled or changed direction. What did you do for the people on it?",
      ],
      manager: [
        "Tell me about a time you took your team through a change they hadn't asked for.",
        "Think of a project your team cared about that got cancelled. How did you tell them, and what came next?",
      ],
      director: [
        "Tell me about a time you changed how your teams were organized. Why, and how did people take it?",
        "Think of a change that some of your own managers were against. How did you lead them through it?",
      ],
    },
    dig: "how they told people and what they couldn't tell them, who took it worst and what they did for them, what they got wrong on the way, how they knew the change had landed",
    strong: [
      "Says why the change was needed in words the team would accept.",
      "Told people early, said what wasn't known yet, and listened to those who were against it.",
      "Shows it landed, with something people did differently months later.",
    ],
  },
  {
    id: "unpopular-call",
    title: "Unpopular technical call",
    about: "You made a technical decision your team didn't like",
    group: "Getting it done",
    questions: {
      lead: [
        "Tell me about a technical decision you made that most of the team disagreed with.",
        "Think of a time you had to end a long technical argument. How did you do it?",
      ],
      manager: [
        "Tell me about a technical decision you took although your engineers wanted something else.",
        "Think of a technical argument your team couldn't settle. How did it get decided?",
      ],
      director: [
        "Tell me about a technical direction you set that some of your best engineers were against.",
        "Think of a time you decided between building something and buying it, and people were unhappy. How did you decide?",
      ],
    },
    dig: "what the best argument against it was, why it was theirs to decide and not the team's, what they'd have needed to see to change their mind, how it looks today",
    strong: [
      "Gives the best argument against their own choice.",
      "Says why they decided it themselves and didn't leave it to the team.",
      "Says how it turned out, and how they kept the people who disagreed on board.",
    ],
  },
];

export const isThemeId = (id: unknown): id is ThemeId => THEME_IDS.includes(id as ThemeId);

export function themeOf(id: ThemeId): Theme {
  return THEMES.find((t) => t.id === id)!;
}

/** What makes any story strong, whatever the theme. */
export const STRONG_STORY = [
  "One real time it happened, set up in a few sentences.",
  "What you did, with \"I\" where it was you and \"we\" where it was the team.",
  "Why you did it that way, and what else you could have done.",
  "How it ended, with a number or something people could see.",
  "What you'd do differently now.",
];

/** Leadership rounds start at Lead / Staff. */
export type LeadershipLevel = Exclude<TargetLevel, "senior">;
export const leadershipLevel = (level: TargetLevel): LeadershipLevel => (level === "senior" ? "staff" : level);

export function roleAt(level: TargetLevel): Role {
  return level === "director" ? "director" : level === "em" || level === "senior-em" ? "manager" : "lead";
}
