// The built-in coding problems. The ideas are interview classics; the stories,
// wording, examples and tests are our own. test/fixtures/solutions holds a Java
// solution for each, which the tests run to prove the expected answers.
//
// To add one, see "Adding a coding problem" in CONTRIBUTING.md.

import type { CodingProblem, CodingTest } from "../../../entities/coding";
import { DESIGN_PROBLEMS } from "./designProblems";

const range = (n: number, value: (i: number) => number = (i) => i) => Array.from({ length: n }, (_, i) => value(i));

export type BuiltInProblem = CodingProblem & {
  /** Its place in the list of its kind. It never changes: a new problem takes the next free number. */
  number: number;
  id: string;
  followUp: string;
  /** Large inputs, made only when tests run, that slow approaches don't get through in time. */
  large?: () => CodingTest[];
};

export const PROBLEMS: BuiltInProblem[] = [
  {
    number: 1,
    id: "gift-card",
    title: "Spend the Gift Card",
    difficulty: "Easy",
    statement:
      "You have a gift card that must be used up in one go, on exactly two different items from a shop's catalogue.\n\nGiven the list `prices` and the card's value `card`, return the positions (counting from 0) of the two items whose prices add up to exactly `card`. The positions can come in either order. There is always exactly one such pair.",
    examples: [
      { args: [[12, 5, 30, 8], 20], expected: [0, 3], note: "12 + 8 = 20" },
      { args: [[4, 9, 4], 8], expected: [0, 2], note: "Two items can cost the same." },
    ],
    constraints: ["2 to 200,000 items", "Prices are whole numbers and can be negative (refund vouchers)"],
    call: { kind: "method", name: "pickTwo", params: [{ name: "prices", type: "int[]" }, { name: "card", type: "int" }], returns: "int[]" },
    order: "any",
    hidden: [
      { name: "a negative price", args: [[-5, 3, 25, 11], 20], expected: [0, 2] },
      { name: "one item is half the card", args: [[10, 3, 17, 2], 20], expected: [1, 2] },
      { name: "the pair is at the end", args: [[1, 2, 3, 40, 60], 100], expected: [3, 4] },
      { name: "a card worth nothing", args: [[7, -2, 2, 9], 0], expected: [1, 2] },
    ],
    large: () => [
      { name: "200,000 items", args: [range(200_000, (i) => i * 2 + (i === 199_999 ? 1 : 0)), 399_999 + 399_996], expected: [199_998, 199_999] },
    ],
    followUp: "Nice. Now say the shop sends you the prices already sorted from low to high, and memory is very tight. What would you change?",
  },
  {
    number: 2,
    id: "config-brackets",
    title: "Config File Check",
    difficulty: "Easy",
    statement:
      "A deployment tool refuses config files whose brackets don't line up. There are three kinds: `()`, `[]` and `{}`. Every bracket that opens must be closed by the same kind, in the right order. All other characters are ignored.\n\nGiven the file's text, return `true` if its brackets line up and `false` if they don't.",
    examples: [
      { args: ["server { ports: [80, 443] }"], expected: true },
      { args: ["run(build[)]"], expected: false, note: "The round bracket closes while the square one is still open." },
    ],
    constraints: ["Up to 100,000 characters", "The text can be empty"],
    call: { kind: "method", name: "isValid", params: [{ name: "text", type: "String" }], returns: "boolean" },
    hidden: [
      { name: "empty text", args: [""], expected: true },
      { name: "no brackets", args: ["name = design"], expected: true },
      { name: "never closed", args: ["((a)"], expected: false },
      { name: "closed before it opens", args: [")("], expected: false },
      { name: "an extra one at the end", args: ["{a}[b]}"], expected: false },
      { name: "deeply nested", args: [`${"[(".repeat(5000)}${")]".repeat(5000)}`], expected: true },
    ],
    followUp: "Good. Now the tool should tell people where the problem is. How would you return the position of the first bracket that's wrong?",
  },
  {
    number: 3,
    id: "resell-ticket",
    title: "Resell the Ticket",
    difficulty: "Easy",
    statement:
      "You track the resale price of a concert ticket day by day in `prices`. You may buy one ticket on one day and sell it on a later day.\n\nReturn the largest profit you could have made. If no trade makes money, return 0.",
    examples: [
      { args: [[80, 60, 95, 70, 110]], expected: 50, note: "Buy at 60, sell at 110." },
      { args: [[90, 70, 40]], expected: 0, note: "The price only falls, so don't buy." },
    ],
    constraints: ["1 to 200,000 days", "Prices are from 0 to 1,000,000"],
    call: { kind: "method", name: "bestProfit", params: [{ name: "prices", type: "int[]" }], returns: "int" },
    hidden: [
      { name: "a single day", args: [[50]], expected: 0 },
      { name: "the lowest price comes after the highest", args: [[20, 100, 5, 60]], expected: 80 },
      { name: "a flat price", args: [[30, 30, 30]], expected: 0 },
      { name: "the best sale isn't at the overall lowest price", args: [[50, 95, 10, 40]], expected: 45 },
    ],
    large: () => [{ name: "200,000 days, always rising", args: [range(200_000)], expected: 199_999 }],
    followUp: "Good. Now you can trade as often as you like, holding one ticket at a time. How does your approach change?",
  },
  {
    number: 4,
    id: "undo-step",
    title: "Drop a Step",
    difficulty: "Medium",
    statement:
      "A drawing app keeps its history as a linked list of step numbers, oldest first. The user picks a step by counting back from the newest: 1 is the newest step, 2 the one before it, and so on.\n\nGiven the first node `head` and the count `k`, remove that step and return the first node of the list. `k` is always valid.",
    examples: [
      { args: [[11, 12, 13, 14, 15], 2], expected: [11, 12, 13, 15], note: "The second newest step is 14." },
      { args: [[7], 1], expected: [], note: "Nothing is left." },
    ],
    constraints: ["1 to 100,000 steps", "1 ≤ k ≤ number of steps"],
    call: { kind: "method", name: "dropStep", params: [{ name: "head", type: "ListNode" }, { name: "k", type: "int" }], returns: "ListNode" },
    hidden: [
      { name: "the oldest step", args: [[1, 2, 3], 3], expected: [2, 3] },
      { name: "the newest step", args: [[1, 2, 3], 1], expected: [1, 2] },
      { name: "two steps, drop the first", args: [[5, 6], 2], expected: [6] },
      { name: "repeated numbers", args: [[4, 4, 4, 4], 3], expected: [4, 4, 4] },
    ],
    followUp: "Good. Suppose the list is so long you only want to walk through it once. Does your version do that, and if not, could it?",
  },
  {
    number: 5,
    id: "fresh-playlist",
    title: "Longest Fresh Stretch",
    difficulty: "Medium",
    statement:
      "A radio station logs the id of every song it plays, in order. Listeners complain about repeats, so the station wants to know its best run: the longest stretch of songs played one after another in which no song appears twice.\n\nGiven `songs`, return the length of that stretch.",
    examples: [
      { args: [[3, 8, 5, 3, 9, 8]], expected: 4, note: "8, 5, 3, 9 has no repeats." },
      { args: [[6, 6, 6]], expected: 1 },
    ],
    constraints: ["0 to 100,000 songs", "Ids are any whole numbers"],
    call: { kind: "method", name: "longestFresh", params: [{ name: "songs", type: "int[]" }], returns: "int" },
    hidden: [
      { name: "nothing played", args: [[]], expected: 0 },
      { name: "no repeats at all", args: [[9, 1, 7, 2]], expected: 4 },
      { name: "an old repeat outside the stretch", args: [[1, 2, 2, 1, 3, 4]], expected: 4 },
      { name: "negative ids", args: [[-1, -2, -1, -3, -2]], expected: 3 },
    ],
    large: () => [{ name: "100,000 different songs", args: [range(100_000)], expected: 100_000 }],
    followUp: "Nice. Now a song may come back once within the stretch, but not twice. What would you change?",
  },
  {
    number: 6,
    id: "busy-blocks",
    title: "Busy Blocks",
    difficulty: "Medium",
    statement:
      "A calendar holds meetings as `[start, end]` pairs, in minutes since midnight, in no particular order. To show a person's day, meetings that overlap or touch are drawn as one busy block.\n\nGiven `meetings`, return the busy blocks as `[start, end]` pairs, earliest first.",
    examples: [
      { args: [[[600, 660], [540, 570], [630, 700]]], expected: [[540, 570], [600, 700]] },
      { args: [[[480, 510], [510, 540]]], expected: [[480, 540]], note: "They touch, so they're one block." },
    ],
    constraints: ["0 to 50,000 meetings", "start ≤ end for every meeting"],
    call: { kind: "method", name: "busyBlocks", params: [{ name: "meetings", type: "int[][]" }], returns: "int[][]" },
    hidden: [
      { name: "an empty day", args: [[]], expected: [] },
      { name: "one meeting inside another", args: [[[60, 300], [100, 120], [310, 320]]], expected: [[60, 300], [310, 320]] },
      { name: "a chain that joins up", args: [[[30, 50], [10, 20], [20, 35]]], expected: [[10, 50]] },
      { name: "the same meeting twice", args: [[[5, 9], [5, 9]]], expected: [[5, 9]] },
      { name: "a meeting of no length", args: [[[15, 15], [20, 25]]], expected: [[15, 15], [20, 25]] },
    ],
    large: () => [
      { name: "50,000 meetings, latest first", args: [range(50_000).map((i) => [(50_000 - i) * 4, (50_000 - i) * 4 + 4])], expected: [[4, 200_004]] },
    ],
    followUp: "Good. Now meetings come in one at a time, all day long, and people want the blocks after each one. How would you keep them up to date?",
  },
  {
    number: 7,
    id: "garden-beds",
    title: "Garden Beds",
    difficulty: "Medium",
    statement:
      "A drone photographs a garden as a grid: `1` is planted, `0` is bare. Planted squares that share a side belong to the same bed; squares that only touch at a corner don't.\n\nGiven `grid`, return the size of the largest bed, counted in squares. If nothing is planted, return 0.",
    examples: [
      { args: [[[1, 1, 0], [0, 1, 0], [1, 0, 1]]], expected: 3 },
      { args: [[[0, 0], [0, 0]]], expected: 0 },
    ],
    constraints: ["1 to 500 rows and columns", "All rows are the same length"],
    call: { kind: "method", name: "largestBed", params: [{ name: "grid", type: "int[][]" }], returns: "int" },
    hidden: [
      { name: "a single planted square", args: [[[1]]], expected: 1 },
      { name: "corners don't count", args: [[[1, 0, 1], [0, 1, 0], [1, 0, 1]]], expected: 1 },
      { name: "a bed that winds back up", args: [[[1, 0, 1, 1], [1, 0, 0, 1], [1, 1, 1, 1]]], expected: 9 },
      { name: "one long row", args: [[[1, 1, 0, 1, 1, 1]]], expected: 3 },
    ],
    large: () => [{ name: "500 by 500, all planted", args: [range(500).map(() => range(500, () => 1))], expected: 250_000 }],
    followUp: "Good. You may plant one extra square anywhere. How would you find the largest bed you could end up with?",
  },
  {
    number: 8,
    id: "release-waves",
    title: "Release Waves",
    difficulty: "Medium",
    statement:
      "A company has `n` services, numbered 0 to n - 1. Some can only be released after others: `[a, b]` in `rules` means service `a` must go out before service `b`.\n\nServices whose requirements are all out can be released together, as one wave. Return the smallest number of waves needed to release everything, or -1 if the rules make it impossible.",
    examples: [
      { args: [4, [[0, 1], [0, 2], [1, 3], [2, 3]]], expected: 3, note: "Wave one: 0. Wave two: 1 and 2. Wave three: 3." },
      { args: [2, [[0, 1], [1, 0]]], expected: -1, note: "Each waits for the other." },
    ],
    constraints: ["1 to 50,000 services", "0 to 100,000 rules, and a rule can appear twice"],
    call: { kind: "method", name: "countWaves", params: [{ name: "n", type: "int" }, { name: "rules", type: "int[][]" }], returns: "int" },
    hidden: [
      { name: "no rules", args: [5, []], expected: 1 },
      { name: "a loop off to the side", args: [4, [[0, 1], [2, 3], [3, 2]]], expected: -1 },
      { name: "a rule given twice", args: [3, [[0, 1], [0, 1], [1, 2]]], expected: 3 },
      { name: "a short way and a long way to the same service", args: [4, [[0, 3], [0, 1], [1, 2], [2, 3]]], expected: 4 },
      { name: "a service that waits for itself", args: [1, [[0, 0]]], expected: -1 },
    ],
    large: () => [{ name: "a chain of 50,000 services", args: [50_000, range(49_999).map((i) => [i, i + 1])], expected: 50_000 }],
    followUp: "Nice. Now each service takes its own number of minutes to release, and services can go out as soon as they're ready. How long does the whole release take?",
  },
  {
    number: 9,
    id: "busiest-pages",
    title: "Busiest Pages",
    difficulty: "Medium",
    statement:
      "A web server logs the address of every page it serves. Marketing wants the `k` pages that were served most.\n\nGiven the log `visits` and `k`, return those pages, the busiest first. When two pages were served equally often, the one that comes first alphabetically goes first. `k` is never more than the number of different pages.",
    examples: [
      { args: [["/home", "/cart", "/home", "/help", "/cart", "/home"], 2], expected: ["/home", "/cart"] },
      { args: [["/b", "/a", "/c"], 2], expected: ["/a", "/b"], note: "All served once, so they go alphabetically." },
    ],
    constraints: ["1 to 100,000 visits", "Addresses are lower-case text"],
    call: { kind: "method", name: "busiest", params: [{ name: "visits", type: "String[]" }, { name: "k", type: "int" }], returns: "List<String>" },
    hidden: [
      { name: "one page", args: [["/x", "/x"], 1], expected: ["/x"] },
      { name: "a tie for the last place", args: [["/d", "/d", "/b", "/c", "/b", "/c", "/d"], 2], expected: ["/d", "/b"] },
      { name: "all pages asked for", args: [["/m", "/n", "/n"], 2], expected: ["/n", "/m"] },
    ],
    large: () => [
      { name: "100,000 different pages", args: [range(100_000).map((i) => `/p${String(i).padStart(6, "0")}`), 3], expected: ["/p000000", "/p000001", "/p000002"] },
    ],
    followUp: "Good. Now the log never ends and marketing looks at a live top ten. What would you keep in memory, and what would you give up?",
  },
  {
    number: 10,
    id: "recent-files",
    title: "Recent Files",
    difficulty: "Medium",
    statement:
      "A text editor keeps the contents of files in memory, but only of the `capacity` files used most recently.\n\nBuild the class `RecentFiles`:\n`open(id)` returns the size of file `id` if it's in memory, or -1 if it isn't. Finding it counts as using it.\n`save(id, size)` stores the file, or updates its size. That counts as using it too. If there are now more than `capacity` files, the one that hasn't been used for longest is dropped.\n\nBoth should take the same short time however many files are in memory.",
    examples: [
      {
        args: { ops: ["RecentFiles", "save", "save", "open", "save", "open", "open"], args: [[2], [1, 10], [2, 20], [1], [3, 30], [2], [3]] },
        expected: [null, null, null, 10, null, -1, 30],
        note: "Opening file 1 keeps it, so file 2 is dropped when 3 comes in.",
      },
    ],
    constraints: ["capacity is at least 1", "Up to 100,000 calls", "Sizes are 0 or more"],
    call: {
      kind: "class",
      name: "RecentFiles",
      params: [{ name: "capacity", type: "int" }],
      methods: [
        { name: "open", params: [{ name: "id", type: "int" }], returns: "int" },
        { name: "save", params: [{ name: "id", type: "int" }, { name: "size", type: "int" }], returns: "void" },
      ],
    },
    hidden: [
      { name: "room for one file", args: { ops: ["RecentFiles", "save", "save", "open", "open"], args: [[1], [1, 5], [2, 6], [1], [2]] }, expected: [null, null, null, -1, 6] },
      {
        name: "saving again counts as using it",
        args: { ops: ["RecentFiles", "save", "save", "save", "save", "open", "open", "open"], args: [[2], [1, 1], [2, 2], [1, 7], [3, 3], [1], [2], [3]] },
        expected: [null, null, null, null, null, 7, -1, 3],
      },
      { name: "opening a file that was never saved", args: { ops: ["RecentFiles", "open", "save", "open"], args: [[3], [9], [9, 0], [9]] }, expected: [null, -1, null, 0] },
    ],
    large: () => {
      const n = 20_000;
      const ops = ["RecentFiles", ...range(n).map(() => "save"), ...range(n).map(() => "open"), "save", "open", "open"];
      const args = [[n], ...range(n).map((i) => [i, i]), ...range(n).map((i) => [i]), [n, 1], [0], [1]];
      return [{ name: "20,000 files, all opened again", args: { ops, args }, expected: [null, ...range(n).map(() => null), ...range(n), null, -1, 1] }];
    },
    followUp: "Good. Now several threads use this at the same time. What can go wrong, and how would you handle it?",
  },
  {
    number: 11,
    id: "exact-postage",
    title: "Exact Postage",
    difficulty: "Medium",
    statement:
      "A parcel needs stamps worth exactly `postage` cents. The post office sells stamps with the values in `stamps`, as many of each as you like.\n\nReturn the smallest number of stamps that add up to exactly `postage`, or -1 if it can't be done.",
    examples: [
      { args: [[1, 7, 10], 14], expected: 2, note: "7 + 7. Starting with the 10 would take five stamps." },
      { args: [[4, 6], 9], expected: -1 },
    ],
    constraints: ["1 to 20 different stamps, each worth at least 1", "0 ≤ postage ≤ 50,000"],
    call: { kind: "method", name: "fewestStamps", params: [{ name: "stamps", type: "int[]" }, { name: "postage", type: "int" }], returns: "int" },
    hidden: [
      { name: "no postage needed", args: [[5], 0], expected: 0 },
      { name: "one stamp does it", args: [[2, 9, 30], 30], expected: 1 },
      { name: "every stamp is too big", args: [[50, 80], 20], expected: -1 },
      { name: "the biggest stamp leads to a dead end", args: [[5, 9], 15], expected: 3 },
    ],
    large: () => [{ name: "50,000 cents", args: [[1, 3, 499, 500], 50_000], expected: 100 }],
    followUp: "Nice. Now the post office has only a few of each stamp left, and tells you how many. What changes?",
  },
  {
    number: 12,
    id: "smallest-truck",
    title: "Smallest Truck",
    difficulty: "Medium",
    statement:
      "Boxes stand in a line and must be shipped in that order. One truck makes one trip a day. Each day it's loaded from the front of the line, with any number of boxes, as long as they don't weigh more than it can carry.\n\nGiven the box weights and a deadline of `days` days, return the smallest carrying capacity that gets everything shipped in time.",
    examples: [
      { args: [[4, 2, 6, 3, 5], 3], expected: 8, note: "Day one: 4 + 2. Day two: 6. Day three: 3 + 5." },
      { args: [[9, 1, 1], 1], expected: 11 },
    ],
    constraints: ["1 to 50,000 boxes", "Weights are from 1 to 500", "1 ≤ days ≤ number of boxes"],
    call: { kind: "method", name: "smallestTruck", params: [{ name: "weights", type: "int[]" }, { name: "days", type: "int" }], returns: "int" },
    hidden: [
      { name: "a day for every box", args: [[3, 8, 2], 3], expected: 8 },
      { name: "one box", args: [[7], 1], expected: 7 },
      { name: "one heavy box among light ones", args: [[1, 1, 50, 1, 1], 2], expected: 52 },
    ],
    large: () => [{ name: "50,000 boxes", args: [range(50_000, () => 500), 2], expected: 12_500_000 }],
    followUp: "Good. Now boxes can be loaded in any order you like. Is it still the same kind of problem?",
  },
  {
    number: 13,
    id: "shortest-clip",
    title: "Shortest Clip",
    difficulty: "Hard",
    statement:
      "A video is cut into scenes, and each scene shows one person. `scenes` lists who is in each scene, in order. An editor wants the shortest run of scenes, one after another, that shows everyone on the list `cast` at least once.\n\nReturn how many scenes it takes, or 0 if it isn't possible.",
    examples: [
      { args: [["ana", "bo", "ana", "cy", "bo"], ["ana", "bo", "cy"]], expected: 3, note: "ana, cy, bo" },
      { args: [["ana", "ana"], ["ana", "bo"]], expected: 0 },
    ],
    constraints: ["1 to 100,000 scenes", "1 to 1,000 names in cast, all different"],
    call: { kind: "method", name: "shortestClip", params: [{ name: "scenes", type: "String[]" }, { name: "cast", type: "String[]" }], returns: "int" },
    hidden: [
      { name: "one person", args: [["x", "y", "z"], ["z"]], expected: 1 },
      { name: "the whole video is needed", args: [["a", "c", "c", "b"], ["b", "a"]], expected: 4 },
      { name: "other people in between", args: [["a", "q", "q", "b", "q", "a"], ["a", "b"]], expected: 3 },
      { name: "someone who never appears", args: [["a", "b"], ["a", "b", "k"]], expected: 0 },
    ],
    large: () => [
      {
        name: "100,000 scenes",
        args: [["start", ...range(99_998).map(() => "crowd"), "end"], ["start", "end"]],
        expected: 100_000,
      },
    ],
    followUp: "Nice. Now some people on the list must appear more than once, say Ana three times. How much of your solution survives?",
  },
  {
    number: 14,
    id: "peak-load",
    title: "Peak Load",
    difficulty: "Hard",
    statement:
      "A monitor records a server's load once a second. A chart shows, for every stretch of `k` seconds in a row, the highest load in that stretch.\n\nGiven `load` and `k`, return those highest values in order: one for seconds 1 to k, the next for seconds 2 to k + 1, and so on.",
    examples: [
      { args: [[2, 9, 4, 1, 6, 3], 3], expected: [9, 9, 6, 6] },
      { args: [[5, 5], 1], expected: [5, 5] },
    ],
    constraints: ["1 to 200,000 readings", "1 ≤ k ≤ number of readings"],
    call: { kind: "method", name: "peaks", params: [{ name: "load", type: "int[]" }, { name: "k", type: "int" }], returns: "int[]" },
    hidden: [
      { name: "one stretch", args: [[3, 1, 2], 3], expected: [3] },
      { name: "a falling load", args: [[9, 7, 5, 3], 2], expected: [9, 7, 5] },
      { name: "equal peaks", args: [[4, 4, 1, 4], 2], expected: [4, 4, 4] },
      { name: "negative readings", args: [[-3, -1, -2, -8], 2], expected: [-1, -1, -2] },
    ],
    large: () => [
      { name: "200,000 readings, falling, k = 100,000", args: [range(200_000, (i) => 200_000 - i), 100_000], expected: range(100_001, (i) => 200_000 - i) },
    ],
    followUp: "Good. Now readings arrive live and sometimes a second late. What would you change, and what would you tell the people reading the chart?",
  },
];

export function findProblem(id: string | undefined): BuiltInProblem | undefined {
  return [...PROBLEMS, ...DESIGN_PROBLEMS].find((p) => p.id === id);
}

/** The tests that only count, with the large ones made on the spot. */
export function hiddenTests(problem: CodingProblem): CodingTest[] {
  return [...problem.hidden, ...(findProblem(problem.id)?.large?.() ?? [])];
}
