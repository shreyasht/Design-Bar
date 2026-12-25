// Hobbs follows the code as it's written and speaks up only when something is
// clearly off. As with the canvas (canvasNudge.ts), he asks about what he sees;
// he never says what's wrong or how to fix it.

import { chatCompletion, type ChatMessage } from "../../../shared/lib/ai/chatCompletion";
import { lineDiff } from "../../../shared/utils/lineDiff";
import { parseNudge, type CanvasLook, type NudgeInput } from "./canvasNudge";

// Things a hint would name. He may only say one the candidate, the question or the
// code already mentioned.
const CODE_SOLUTION_WORDS =
  /\b(?:hash\w*|maps?|sets?|dictionar\w*|stacks?|queues?|deques?|heaps?|priority queues?|linked lists?|trees?|tries|trie|graphs?|arrays?|two pointers?|pointers?|sliding windows?|windows?|binary search\w*|binary|sort\w*|greedy|recurs\w*|memo\w*|dynamic programming|backtrack\w*|breadth first|depth first|bfs|dfs|union find|topolog\w*|prefix sums?|counters?|cach\w*|base cases?|off by one|overflow\w*|null\w*|empty|negative|duplicates?|edge cases?|bounds?|index\w*|bugs?|mistakes?|wrong|incorrect|missing|forgot\w*|initiali\w*|increment\w*|infinite)\b/g;

// In a low-level design, naming a way to cut the classes gives as much away as naming an algorithm.
const DESIGN_SOLUTION_WORDS = new RegExp(
  `${CODE_SOLUTION_WORDS.source}|${/\b(?:strateg\w*|factor(?:y|ies)|singletons?|observers?|decorators?|builders?|facades?|adapters?|state machines?|patterns?|polymorph\w*|inherit\w*|subclass\w*|interfaces?|abstract\w*|enums?|compos\w*|encapsulat\w*|solid|single responsib\w*|open closed|inject\w*|coupl\w*|decoupl\w*|cohes\w*|extract\w*|(?:new|separate|another|own|smaller) (?:class|classes|type|object)|too much|duplicat\w*|repeat\w*|lock\w*|synchroni\w*|atomic\w*|threads?|race\w*)\b/.source}`,
  "g",
);

/** When Hobbs should speak up, and what he must keep to himself, by kind of interview. */
type Round = { watching: string; speakUp: string[]; stayQuiet: string; example: string; never: string; solutionWords: RegExp };

const CODING: Round = {
  watching: "write code",
  speakUp: [
    "They're solving a different problem than the one asked, or the code contradicts what they said they'd do.",
    "They threw away an approach and started another without saying why.",
    "They've written a good part of the solution and never said how it works.",
  ],
  stayQuiet: "if there's a bug (they should find it), if a case isn't handled,",
  example: "I see you've dropped the second loop. Walk me through what changed.",
  never: "Don't mention cases or inputs. Don't name any algorithm, data structure or technique they haven't mentioned themselves.",
  solutionWords: CODE_SOLUTION_WORDS,
};

const LOW_LEVEL: Round = {
  watching: "design a small system and build its classes",
  speakUp: [
    "They're building something the brief doesn't ask for, or the code contradicts what they said a class is in charge of.",
    "They threw away or merged a main class, or moved its job elsewhere, without saying why.",
    "They've written a good part of it and never said which classes there are or what each is in charge of.",
    "They've put in a large piece from their AI partner and moved on without a word about what it does.",
  ],
  stayQuiet: "if there's a bug or you'd have cut the classes differently (they should find it), if a rule isn't handled yet,",
  example: "I see Account is gone now. Walk me through what changed.",
  never: "Don't mention rules or inputs. Don't suggest a class or a way to split things, and don't name any pattern, language feature or technique they haven't mentioned themselves.",
  solutionWords: DESIGN_SOLUTION_WORDS,
};

function changes({ canvas, before }: CanvasLook): string {
  if (!before) return "(this is your first look)";
  const { added, removed } = lineDiff(before, canvas);
  return [...added.map((l) => `added: ${l}`), ...removed.map((l) => `removed: ${l}`)].slice(0, 60).join("\n") || "(nothing that matters)";
}

/** One look at the code. Resolves to what Hobbs would say, or undefined to stay quiet. */
export const askForCodeNudge = (apiKey: string, model: string, input: NudgeInput) => lookAtCode(apiKey, model, input, CODING);

/** The same in a low-level design interview. */
export const askForDesignNudge = (apiKey: string, model: string, input: NudgeInput) => lookAtCode(apiKey, model, input, LOW_LEVEL);

async function lookAtCode(apiKey: string, model: string, input: NudgeInput, round: Round): Promise<string | undefined> {
  const { question, history, look } = input;
  const conversation = history.map((m) => m.text).join("\n");
  const reply = await chatCompletion(
    apiKey,
    model,
    [
      {
        role: "system",
        content: `You are ${input.interviewerName}, a human interviewer watching a candidate for a ${input.levelLabel} role ${round.watching} in a shared editor. Decide whether to speak up right now. Nearly always you shouldn't: people write code in bits, test it themselves and find their own mistakes, and a good interviewer lets them.

Speak up only if one of these is clearly true:
${round.speakUp.map((when, i) => `${i + 1}. ${when}`).join("\n")}

Stay quiet if you're unsure, if the code is only unfinished, ${round.stayQuiet} if they already explained it, or if you already asked about it.

If you speak up:
- Ask about what you see, neutrally, like "${round.example}"
- Never give a hint. Don't say or suggest that something is wrong, missing, slow or could fail. ${round.never}
- One or two short spoken sentences, no more than 30 words, plain English, no code, no markdown.

Reply with exactly QUIET, or with NUDGE: followed by what you'd say.

The question: ${question || "(not stated)"}`,
      },
      // The talk so far, then what changes with every look, so the AI can reuse what it read last time.
      ...history.map((m): ChatMessage => ({ role: m.role, content: m.text })),
      {
        role: "system",
        content: `What's in the editor now:
${look.canvas}

What changed since you last looked:
${changes(look)}

QUIET or NUDGE?`,
      },
    ],
    { temperature: 0.2, maxTokens: 120 },
  );
  // Code writes words together ("HashMap"), so they're split before comparing.
  const code = `${look.canvas}\n${look.before}`.replace(/([a-z])([A-Z])/g, "$1 $2");
  return parseNudge(reply, [question, conversation, code, look.canvas].join("\n"), round.solutionWords);
}
