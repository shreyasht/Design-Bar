// The interview is about the candidate's own thinking, so the AI partner writes only what they guide
// it to. Its instructions say so (api/askPartner.ts), but a small model can be talked round. So every
// answer is also checked here, in plain code, before it's shown or written into the editor.

import { replyParts } from "../../../entities/coding";

/** How much code it may write goes by how much they've said about it: this many lines, and one more for every word. */
const FREE_LINES = 15;
/** Fewer words than this can't say what a piece of code has to do. */
const MIN_GUIDANCE_WORDS = 4;

const PATTERNS =
  /\b(?:strategy|singleton|observer|decorator|facade|adapter|visitor|mediator|template method|state machine|(?:abstract )?factory (?:pattern|class|method)|(?:builder|state|command|repository|composite|bridge|proxy) pattern|design pattern)\b/i;

/** Names from Java itself, which it may always use, and words that only look like a name at the start of a sentence. */
const JAVA =
  /^(?:Java|JVM|JDK|Object|String\w*|Integer|Long|Double|Float|Boolean|Character|Byte|Short|Void|Number|Math|Big\w+|Iterable|Iterator|\w*(?:List|Map|Set|Queue|Deque|Stack|Exception|Error|Lock|Stream|Reader|Writer|Function|Supplier|Consumer|Predicate|Operator|Optional)|Optional\w*|Collection|Collections|Collectors|Arrays|Entry|Comparator|Comparable|Enum|Record|Objects|Random|Scanner|System|Thread|Runnable|Callable|Executor\w*|Atomic\w+|Duration|Instant|Local\w+|TimeUnit|UUID|Pattern|Matcher|Serializable|Cloneable|AutoCloseable|Override|Test|Main|Class|\w*Future|Files?|Paths?|Semaphore|CountDownLatch|Condition|Currency|Locale|Period|Zoned\w+|Month)$/;
const NOT_A_NAME = /^(?:A|An|The|This|That|These|Each|Every|Any|All|Which|What|Your|My|No|One|Another|Its|I|If|In|New|Public|Abstract|Final|Static|Inner|Nested|Top|Same|Inside|Name|Add|Create|Declare|Define|Give|Make|Mark|Put|Use|Write|Both|Two|Some|Most|Only|Unlike|Like|With|For|Outer|Anonymous|Generic|Normal|Regular)$/;
/** Names that only ever stand for an example. */
const NEUTRAL = /^(?:Example\w*|Foo|Bar|Baz|MyClass|MyEnum|MyInterface|MyRecord|Color|Colour|Day)$/;

const DECLARED = /\b(?:class|interface|enum|record)\s+([A-Z]\w*)/g;
/** "a Spot class", "class called Spot", or `Spot`. */
const MENTIONED = [/\b([A-Z]\w+)`?\*{0,2} (?:class|interface|enum|record|object)(?:es|s)?\b/g, /\b(?:class|interface|enum|record) (?:called |named )?[`*"]*([A-Z]\w+)/g, /`([A-Z]\w+)`/g];
/** A list that opens each line with a name, in comments too. */
const LISTED = /^\s*(?:\/\/\s*(?:(?:[-*•]|\d+[.)])\s+)?|(?:[-*•]|\d+[.)])\s+)[`*"]*([A-Z]\w+)[`*"]*\s*(?:[-:–—(]|$)/gm;

const namesIn = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1]);

export type Overstep = "class" | "pattern" | "size";

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether the words the partner says it follows are really the candidate's, and enough to go by. */
export function isGuided(guidedBy: string, asks: string): boolean {
  const said = new Set(words(asks));
  const quoted = words(guidedBy);
  return quoted.length >= MIN_GUIDANCE_WORDS && quoted.filter((w) => said.has(w)).length >= quoted.length * 0.85;
}

/**
 * What an answer decides that's the candidate's to decide, if anything. `own` is what they've written
 * themselves, and `guidance` what they've said since the partner last wrote something.
 */
export function overstep(reply: string, own: { asks: string; code: string; guidance?: string }): Overstep | undefined {
  const theirs = `${own.asks}\n${own.code}`.toLowerCase();
  // Their own words count in any form: "spots" covers Spot, and "parking spot" covers ParkingSpot.
  // In the code only the types do, because its first parameters came with the problem.
  const asked = own.asks.toLowerCase().replace(/[^a-z0-9]/g, "");
  const inCode = new Set(namesIn(own.code, DECLARED));
  const isNew = (name: string) =>
    !JAVA.test(name) && !NOT_A_NAME.test(name) && !NEUTRAL.test(name) && !/^[A-Z0-9_]+$/.test(name) && !inCode.has(name) && !asked.includes(name.toLowerCase());
  const parts = replyParts(reply);
  const text = (code: boolean) => parts.filter((p) => p.code === code).map((p) => p.text).join("\n");
  const code = text(true);
  const prose = text(false);
  if (namesIn(code, DECLARED).some(isNew) || MENTIONED.some((m) => namesIn(prose, m).some(isNew)) || namesIn(`${prose}\n${code}`, LISTED).filter(isNew).length > 1) {
    return "class";
  }
  const pattern = `${prose}\n${code}`.match(PATTERNS)?.[0].toLowerCase();
  if (pattern && !theirs.includes(pattern.split(" ")[0])) return "pattern";
  if (code.split("\n").filter((l) => /[\p{L}\p{N}]/u.test(l)).length > FREE_LINES + words(own.guidance ?? own.asks).length) return "size";
  return undefined;
}

/** What the candidate reads instead of an answer that oversteps. */
export const HAND_BACK: Record<Overstep, string> = {
  class: "Which classes there are is your decision, so I'll leave that to you. Tell me which one you want and what it's in charge of, and I can write it.",
  pattern: "How to shape the design is your decision. Tell me what a piece has to do, and I can help you write it in Java.",
  size: "That's more code than you've told me about. Pick one part and tell me what goes in, what comes out and which rule it follows.",
};

/** What the candidate reads when the partner was about to write without enough to go by. */
export const ASK_FIRST = "Before I write anything: which class does it go in, what does it get, what does it give back, and which rule does it follow?";
