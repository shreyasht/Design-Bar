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

function changes({ canvas, before }: CanvasLook): string {
  if (!before) return "(this is your first look)";
  const { added, removed } = lineDiff(before, canvas);
  return [...added.map((l) => `added: ${l}`), ...removed.map((l) => `removed: ${l}`)].slice(0, 60).join("\n") || "(nothing that matters)";
}

/** One look at the code. Resolves to what Hobbs would say, or undefined to stay quiet. */
export async function askForCodeNudge(apiKey: string, model: string, input: NudgeInput): Promise<string | undefined> {
  const { question, history, look } = input;
  const conversation = history.map((m) => m.text).join("\n");
  const reply = await chatCompletion(
    apiKey,
    model,
    [
      {
        role: "system",
        content: `You are ${input.interviewerName}, a human interviewer watching a candidate for a ${input.levelLabel} role write code in a shared editor. Decide whether to speak up right now. Nearly always you shouldn't: people write code in bits, test it themselves and find their own mistakes, and a good interviewer lets them.

Speak up only if one of these is clearly true:
1. They're solving a different problem than the one asked, or the code contradicts what they said they'd do.
2. They threw away an approach and started another without saying why.
3. They've written a good part of the solution and never said how it works.

Stay quiet if you're unsure, if the code is only unfinished, if there's a bug (they should find it), if a case isn't handled, if they already explained it, or if you already asked about it.

If you speak up:
- Ask about what you see, neutrally, like "I see you've dropped the second loop. Walk me through what changed."
- Never give a hint. Don't say or suggest that something is wrong, missing, slow or could fail. Don't mention cases or inputs. Don't name any algorithm, data structure or technique they haven't mentioned themselves.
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
  return parseNudge(reply, [question, conversation, code, look.canvas].join("\n"), CODE_SOLUTION_WORDS);
}
