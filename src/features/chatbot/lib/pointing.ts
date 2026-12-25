// Which boxes on the canvas Hobbs is asking about, so they can be outlined while you answer.
// Worked out from the words he says: a box he doesn't name is never outlined, so it's no extra hint.

import type { ChatbotMessage } from "../../../entities/chatbot";
import type { SceneNode } from "../../../shared/lib/canvas/sceneGraph";
import { asksForThinkingTime, isCheckIn } from "./turnTaking";

/** More boxes than this in one question and he's asking about the design as a whole. */
const MAX_BOXES = 2;
/** Boxes for people: "what does a user see?" is about them, not about the box. */
const PEOPLE = /^(?:end )?(?:users?|customers?|people)$/;
const REFERS_BACK = /\b(?:it|its|this|that|they|them|there|these|those)\b/i;
const ASKS_WITHOUT_QUESTION_MARK = /^(?:(?:okay|ok|so|now|and|then|alright|right|got it),? )*(?:tell me|walk me|talk me|take me|explain|describe)\b/i;

/** Lower case words with one space around each, so " cache " can be looked up in it. */
const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** A full stop inside a name ("Node.js") doesn't end a sentence. */
const sentencesOf = (text: string) => text.match(/\S.*?(?:[.?!]+(?=\s|$)|$)/gs) ?? [];
const asks = (sentence: string) => /\?\W*$/.test(sentence) || ASKS_WITHOUT_QUESTION_MARK.test(sentence);

/** "Redis cache (LRU)" is called "Redis cache" out loud. */
const spokenName = (label: string) => words(label.split(/[(:,]| - /)[0]).trim();

function boxesNamedIn(sentence: string, nodes: SceneNode[]): string[] {
  const boxes = nodes
    .map((n) => ({ id: n.id, name: spokenName(n.label) }))
    .filter((b) => b.name && !b.name.startsWith("unlabelled ") && !PEOPLE.test(b.name))
    // The longest name first, so "cache invalidator" isn't also taken for "cache".
    .sort((a, b) => b.name.length - a.name.length);
  let left = words(sentence);
  const named: string[] = [];
  for (const box of boxes) {
    // "The cache" is enough for "Redis cache" when no other box has that word.
    const last = box.name.split(" ").pop()!;
    const only = /\p{L}{3}/u.test(last) && boxes.every((o) => o === box || !` ${o.name} `.includes(` ${last} `));
    const said = [` ${box.name} `, ...(only ? ["the", "your", "that", "this"].map((w) => ` ${w} ${last} `) : [])].find((s) => left.includes(s));
    if (!said) continue;
    named.push(box.id);
    left = left.replaceAll(said, " | ");
  }
  return named;
}

/** The boxes a question of Hobbs's is about; none when he asks nothing or names no box. */
export function boxesAskedAbout(line: string, nodes: SceneNode[]): string[] {
  const sentences = sentencesOf(line);
  let i = sentences.map(asks).lastIndexOf(true);
  let named: string[] = [];
  // "Your cache sits in front of the database. What happens when it restarts?"
  for (; i >= 0; i--) {
    named = boxesNamedIn(sentences[i], nodes);
    if (named.length || !REFERS_BACK.test(sentences[i])) break;
  }
  return named.length <= MAX_BOXES ? named : [];
}

/** Hobbs's question that's still open; undefined once you've answered. Asking for time to think isn't an answer. */
export function openQuestion(messages: ChatbotMessage[]): string | undefined {
  for (const m of [...messages].reverse()) {
    if (m.role === "user") {
      if (!asksForThinkingTime(m.text)) return undefined;
    } else if (!isCheckIn(m.text) && sentencesOf(m.text).some(asks)) return m.text;
  }
  return undefined;
}
