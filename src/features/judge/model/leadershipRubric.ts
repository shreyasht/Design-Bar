// The written rubric for leadership rounds: real stories about people, conflict and hard calls.
// Same shape and scale as the others: 3 meets the bar for the level, and the judge only sees
// the bar for your level. The rounds start at Lead / Staff, so there's no bar for Senior.

import type { LeadershipLevel } from "../../../entities/leadership";
import type { RubricArea } from "./rubric";

export const LEADERSHIP_BARS: Record<LeadershipLevel, string> = {
  staff: `Lead / Staff Engineer bar: real stories about moving a team or a neighbouring team without being anyone's manager. They took the first step themselves, talked to people directly, and can say what came of it. They usually have no direct reports, so never mark them down for not having hired, promoted, rated or let go of anyone.`,
  "senior-staff": `Senior Staff Engineer bar: everything at Lead / Staff, with stories that reach several teams or senior people. They changed how others work, and it lasted without them. They usually have no direct reports, so never mark them down for not having hired, promoted, rated or let go of anyone.`,
  em: `Engineering Manager bar: stories about people they managed, told fairly. They act early, say hard things directly and kindly, make a decision and own it, and can show what changed for the person, the team and the work.`,
  "senior-em": `Senior Engineering Manager bar: everything at Engineering Manager, across several teams and partly through leads or managers who report to them. They choose what to handle themselves, and they fix what let the problem happen as well as the problem.`,
  director: `Director of Engineering bar: stories led through other managers, tied to what the business needed. They shape teams, make costly calls with incomplete information, carry them upwards and downwards, and are honest about what those calls did to people.`,
};

export const LEADERSHIP_RUBRIC: RubricArea[] = [
  {
    name: "Real Stories",
    covers: "Whether they tell about one thing that really happened, that fits the question and had something at stake.",
    below: '1: only opinions, or what they "usually" or "would" do. 2: starts from something real but stays general, picks something with nothing at stake, or answers a different question.',
    bar: "Each question gets one real time it happened, with enough detail (when, who by role, what was at stake) that it couldn't be about anyone else.",
    above: "4: picks stories where it was really hard and could have gone either way. 5: each story shows a different side of them, and none is polished to make them look good.",
  },
  {
    name: "Your Part",
    covers: 'What they did themselves: "I" and "we" kept apart, what they decided, said and did, and what others did.',
    below: '1: it\'s all "we", also when they\'re asked. 2: their part only comes out after the interviewer asks for it, or stays at "I was involved" or "I drove it".',
    bar: {
      staff: "Says what they did and said themselves, and how they got people to act without being their manager.",
      "senior-staff": "Says what they did themselves, who they brought in and why, and how it went on without them.",
      em: "Says what they decided and what they said to people, and gives the team credit for the rest.",
      "senior-em": "Says what they did themselves, what they handed to a lead or manager, and why they split it that way.",
      director: "Says what only they could do, what they left to their managers, and how they checked on it.",
    },
    above: "4: gives the words they used in the hard moment. 5: also says what they chose not to do themselves, and why.",
  },
  {
    name: "Judgment",
    covers: "Why they did it that way: what they knew then, what else they could have done, and what each way would cost.",
    below: "1: no reasons, or things just happened to them. 2: one reason, given afterwards, with no other way considered.",
    bar: {
      staff: "Gives the reason for the main step, and says when they went on alone and when they brought in a manager.",
      "senior-staff": "Weighs at least two ways to go, and says who would win and who would lose with each.",
      em: "Weighs at least two ways to go, and says what each meant for the person and for the team.",
      "senior-em": "Weighs at least two ways to go, and also changes what let the problem happen.",
      director: "Says what they knew and didn't know, what the call would cost, and why they made it then.",
    },
    above: "4: gives the best argument against what they did. 5: also says what would have made them decide otherwise.",
  },
  {
    name: "Care and Directness",
    covers: "How they treat people in the story: saying hard things early and to the person, listening, being fair to someone who isn't in the room.",
    below: "1: blames or mocks the other person, or went around them. 2: kind but vague, so the person never heard the problem, or direct with no interest in the other side.",
    bar: "Told the person directly, can say how it looked from their side, and speaks of them with respect.",
    above: "4: listened, and changed something because of what they heard. 5: the person would come away from this story feeling fairly treated, even where it ended badly.",
  },
  {
    name: "Results",
    covers: "How it ended and how they know: a number, or something people could see. A bad ending told honestly counts as much as a good one.",
    below: '1: the story has no ending. 2: "it went well" or "everyone was happy", with nothing behind it.',
    bar: {
      staff: "Says how it ended, with a number or a change others could see.",
      "senior-staff": "Says how it ended with a number or a change others could see, and whether it lasted.",
      em: "Says how it ended for the work and for the people, with a number or a change others could see.",
      "senior-em": "Says how it ended for the work and for the people, with a number, and what stayed changed afterwards.",
      director: "Ties the ending to what the business got or paid, with a number, and to what it did to people.",
    },
    above: "4: says what was still not good. 5: separates what came from them from what would have happened anyway.",
  },
  {
    name: "Holding Up",
    covers: "What happened when the interviewer dug in: whether answers got more exact, fit together, and answered what was asked.",
    below: "1: the story changes, or falls apart at the first follow-up. 2: goes around questions, repeats the first answer, or can't give a detail they'd have to remember.",
    bar: "Answers most follow-ups directly, and the details fit what they said before.",
    above: "4: gets more exact the deeper it goes. 5: brings up the weak spot in the story before being asked.",
  },
  {
    name: "Learning",
    covers: "Whether they own their share of what went wrong, and do something differently because of it.",
    below: '1: nothing was their fault, or there\'s nothing they\'d change. 2: a lesson anyone could give ("communicate more"), or a strength dressed up as a mistake.',
    bar: "Names something they got wrong or would do differently, and what they do now instead.",
    above: "4: shows it with a later time they did it differently. 5: also passed it on, or changed how the team works because of it.",
  },
  {
    name: "Telling It",
    covers: "How easy the stories are to follow: a short setup, then what they did, then how it ended. Speech is messy, so don't count filler words. Time extensions count against them.",
    below: "1: hard to tell what happened. 2: the setup takes longer than the story, or the interviewer has to steer them back.",
    bar: "Setup in a few sentences, most of the time on what they did, and an ending. Leaves room for questions.",
    above: "4: says in the first sentence what the story is about. 5: also stops at the right moment, and lets the interviewer choose where to dig.",
  },
];
