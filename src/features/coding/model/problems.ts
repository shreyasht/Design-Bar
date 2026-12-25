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
  {
    number: 15,
    id: "merge-queues",
    title: "Merge the Queues",
    difficulty: "Easy",
    statement:
      "Two ticket counters become one, and their queues have to be joined. Everyone holds a number, and in each queue the numbers already go from low to high.\n\nGiven the queues `left` and `right`, return one queue with everyone in it, from low to high.",
    examples: [
      { args: [[2, 5, 9], [1, 6]], expected: [1, 2, 5, 6, 9] },
      { args: [[], [4, 4]], expected: [4, 4], note: "One queue can be empty, and numbers can repeat." },
    ],
    constraints: ["0 to 60,000 people in each queue", "Numbers can be negative (guests)"],
    call: { kind: "method", name: "merge", params: [{ name: "left", type: "int[]" }, { name: "right", type: "int[]" }], returns: "int[]" },
    hidden: [
      { name: "both empty", args: [[], []], expected: [] },
      { name: "everyone on the right comes first", args: [[10, 11], [1, 2, 3]], expected: [1, 2, 3, 10, 11] },
      { name: "the same numbers in both", args: [[3, 3, 7], [3, 7]], expected: [3, 3, 3, 7, 7] },
      { name: "negative numbers", args: [[-5, 0], [-6, -5, 8]], expected: [-6, -5, -5, 0, 8] },
    ],
    large: () => [
      { name: "60,000 people in each queue", args: [range(60_000, (i) => i * 2), range(60_000, (i) => i * 2 + 1)], expected: range(120_000) },
    ],
    followUp: "Good. Now fifty counters become one, each with its own sorted queue. How would you do it, and what does it cost?",
  },
  {
    number: 16,
    id: "one-off-order",
    title: "The One-Off Order",
    difficulty: "Easy",
    statement:
      "A shop wants to write to the first customer who ordered only once. `orders` lists the customer number of every order, oldest first.\n\nReturn the number of that customer: the one whose single order came earliest. If everybody ordered more than once, return -1.",
    examples: [
      { args: [[7, 3, 7, 5, 3, 8]], expected: 5, note: "5 and 8 ordered once, and 5 came first." },
      { args: [[2, 2]], expected: -1 },
    ],
    constraints: ["1 to 200,000 orders", "Customer numbers are 0 or more"],
    call: { kind: "method", name: "firstOneOff", params: [{ name: "orders", type: "int[]" }], returns: "int" },
    hidden: [
      { name: "a single order", args: [[0]], expected: 0 },
      { name: "the last order is the only one-off", args: [[4, 6, 6, 4, 9]], expected: 9 },
      { name: "the first order is a one-off", args: [[9, 1, 1, 2]], expected: 9 },
      { name: "someone who ordered three times", args: [[5, 5, 5, 1]], expected: 1 },
    ],
    large: () => [
      { name: "200,000 orders, one of them a one-off", args: [[...range(100_000), ...range(99_999)]], expected: 99_999 },
    ],
    followUp: "Nice. Now orders keep coming in all day, and the shop asks for this customer after each one. What would you keep?",
  },
  {
    number: 17,
    id: "referral-chain",
    title: "Longest Referral Chain",
    difficulty: "Easy",
    statement:
      "In a referral programme, everyone can bring in at most two new members. The first member is `root`; the people someone brought in are their `left` and `right`.\n\nReturn how many people are in the longest chain of referrals, counting from the first member down. With no members at all, return 0.",
    examples: [
      { args: [[1, 2, 3, null, 4]], expected: 3, note: "1 brought in 2, and 2 brought in 4." },
      { args: [[]], expected: 0 },
    ],
    constraints: ["0 to 10,000 members", "No chain is longer than 1,000 people"],
    call: { kind: "method", name: "longestChain", params: [{ name: "root", type: "TreeNode" }], returns: "int" },
    hidden: [
      { name: "one member", args: [[9]], expected: 1 },
      { name: "only right-hand referrals", args: [[1, null, 2, null, 3, null, 4]], expected: 4 },
      { name: "the longest chain is on the short side's sibling", args: [[1, 2, 3, null, null, 4, 5, 6]], expected: 4 },
      { name: "a full programme of 1,023 members", args: [range(1023)], expected: 10 },
    ],
    followUp: "Good. Now say anyone can bring in as many people as they like, and chains can be a million long. What breaks, and what would you do?",
  },
  {
    number: 18,
    id: "scrambled-labels",
    title: "Scrambled Labels",
    difficulty: "Medium",
    statement:
      "A broken printer mixes up the letters within each label. Labels made of exactly the same letters may have been the same one, so a clerk wants them on one pile.\n\nGiven `labels`, return the piles. Within a pile, keep the labels in the order they were given. The piles can come in any order.",
    examples: [
      { args: [["tea", "tin", "eat", "nit", "ate", "bat"]], expected: [["tea", "eat", "ate"], ["tin", "nit"], ["bat"]] },
      { args: [["aab", "ab"]], expected: [["aab"], ["ab"]], note: "How often a letter appears counts." },
    ],
    constraints: ["1 to 20,000 labels", "Each has 0 to 100 lower-case letters"],
    call: { kind: "method", name: "piles", params: [{ name: "labels", type: "String[]" }], returns: "List<List<String>>" },
    order: "any",
    hidden: [
      { name: "a blank label", args: [["", "a", ""]], expected: [["", ""], ["a"]] },
      { name: "the same label twice", args: [["go", "go", "og"]], expected: [["go", "go", "og"]] },
      { name: "same sum of letters, different letters", args: [["ad", "bc"]], expected: [["ad"], ["bc"]] },
      { name: "same length, different counts", args: [["aabb", "abbb", "bbaa"]], expected: [["aabb", "bbaa"], ["abbb"]] },
      { name: "long runs of letters", args: [["abbbbbbbbbbb", "aaaaaaaaaaab"]], expected: [["abbbbbbbbbbb"], ["aaaaaaaaaaab"]] },
    ],
    large: () => {
      // Every number gets letters of its own: one letter for each digit's place, repeated.
      const label = (i: number) => String(i).padStart(5, "0").split("").map((d, place) => String.fromCharCode(97 + place).repeat(Number(d))).join("");
      return [{ name: "20,000 labels, all different", args: [range(20_000).map((i) => label(i))], expected: range(20_000).map((i) => [label(i)]) }];
    },
    followUp: "Good. Now labels can hold any character in any language. Does your way of telling piles apart still work, and what does it cost?",
  },
  {
    number: 19,
    id: "better-offer",
    title: "Wait for a Better Offer",
    difficulty: "Medium",
    statement:
      "You sell a flat and get one offer a day. Looking back, you want to know for every day how long you'd have had to wait for a better one.\n\nGiven the daily `offers`, return a list with, for each day, the number of days until the first later offer that's higher. Use 0 for a day after which nothing better came.",
    examples: [
      { args: [[50, 40, 45, 60, 55]], expected: [3, 1, 1, 0, 0] },
      { args: [[30, 30]], expected: [0, 0], note: "The same offer again isn't better." },
    ],
    constraints: ["1 to 200,000 days", "Offers are whole numbers from 0 to 1,000,000"],
    call: { kind: "method", name: "daysToWait", params: [{ name: "offers", type: "int[]" }], returns: "int[]" },
    hidden: [
      { name: "a single day", args: [[10]], expected: [0] },
      { name: "always rising", args: [[1, 2, 3, 4]], expected: [1, 1, 1, 0] },
      { name: "one offer beats many", args: [[9, 5, 4, 3, 7]], expected: [0, 3, 2, 1, 0] },
      { name: "equal offers before a better one", args: [[6, 6, 6, 8]], expected: [3, 2, 1, 0] },
    ],
    large: () => [{ name: "200,000 days, always falling", args: [range(200_000, (i) => 200_000 - i)], expected: range(200_000, () => 0) }],
    followUp: "Nice. Now you only care about offers at least ten percent higher. How much of your solution still holds?",
  },
  {
    number: 20,
    id: "enough-desks",
    title: "Enough Desks",
    difficulty: "Medium",
    statement:
      "An office with shared desks takes bookings as `[from, to]` pairs, in minutes since midnight, in no particular order. A desk is free again the moment a booking ends, so a booking that starts right then can use it.\n\nGiven all `bookings` for a day, return the smallest number of desks that's enough for everyone.",
    examples: [
      { args: [[[540, 720], [600, 660], [700, 780]]], expected: 2 },
      { args: [[[540, 600], [600, 660]]], expected: 1, note: "The second one takes over the desk at 600." },
    ],
    constraints: ["0 to 100,000 bookings", "from < to for every booking"],
    call: { kind: "method", name: "desksNeeded", params: [{ name: "bookings", type: "int[][]" }], returns: "int" },
    hidden: [
      { name: "no bookings", args: [[]], expected: 0 },
      { name: "everyone at once", args: [[[1, 9], [2, 8], [3, 7], [4, 6]]], expected: 4 },
      { name: "a long booking and many short ones", args: [[[0, 100], [10, 20], [20, 30], [30, 40]]], expected: 2 },
      { name: "the busy time isn't the first one", args: [[[1, 3], [2, 4], [10, 15], [11, 15], [12, 15]]], expected: 3 },
      { name: "the same booking twice", args: [[[5, 6], [5, 6]]], expected: 2 },
    ],
    large: () => [
      { name: "100,000 bookings that overlap in pairs", args: [range(100_000).map((i) => [(100_000 - i) * 2, (100_000 - i) * 2 + 3])], expected: 2 },
    ],
    followUp: "Good. Now people want to know which desk is theirs, and to sit at the same one all day if they can. What would you change?",
  },
  {
    number: 21,
    id: "exact-streaks",
    title: "Hit the Target Exactly",
    difficulty: "Medium",
    statement:
      "A market stall writes down its result for each day in `days`: a profit, or a loss as a negative number. The owner is curious how often a run of days one after another added up to exactly `target`.\n\nReturn the number of such runs. A run can be a single day, and runs can overlap.",
    examples: [
      { args: [[3, 4, -4, 4, 3], 7], expected: 4, note: "3 + 4, 4 + 3, 3 + 4 - 4 + 4 and 4 - 4 + 4 + 3." },
      { args: [[5, 1], 9], expected: 0 },
    ],
    constraints: ["1 to 200,000 days", "Results are from -10,000 to 10,000", "The answer can be too big for an int"],
    call: { kind: "method", name: "countRuns", params: [{ name: "days", type: "int[]" }, { name: "target", type: "int" }], returns: "long" },
    hidden: [
      { name: "a single day that hits it", args: [[6], 6], expected: 1 },
      { name: "days with no profit or loss", args: [[0, 0, 0], 0], expected: 6 },
      { name: "a negative target", args: [[-2, 5, -7], -2], expected: 2 },
      { name: "the whole list", args: [[1, 2, 3], 6], expected: 1 },
    ],
    large: () => [{ name: "200,000 days, up and down", args: [range(200_000, (i) => (i % 2 ? -1 : 1)), 0], expected: 10_000_000_000 }],
    followUp: "Nice. Now the owner wants the longest such run instead of how many there are. What changes?",
  },
  {
    number: 22,
    id: "office-rumour",
    title: "Office Rumour",
    difficulty: "Medium",
    statement:
      "A rumour spreads through an open-plan office. In `floor`, `0` is an empty desk, `1` is someone who hasn't heard it and `2` is someone who has. Every minute, everyone who knows it tells the people right next to them: in front, behind, left and right.\n\nReturn how many minutes it takes until everyone has heard it, or -1 if somebody never will.",
    examples: [
      { args: [[[2, 1, 1], [0, 1, 0], [1, 1, 1]]], expected: 4 },
      { args: [[[2, 0, 1]]], expected: -1, note: "Nobody sits next to the person on the right." },
    ],
    constraints: ["1 to 500 rows and columns", "All rows are the same length"],
    call: { kind: "method", name: "minutesToSpread", params: [{ name: "floor", type: "int[][]" }], returns: "int" },
    hidden: [
      { name: "everyone already knows", args: [[[2, 2], [0, 2]]], expected: 0 },
      { name: "an empty office", args: [[[0, 0]]], expected: 0 },
      { name: "nobody knows it", args: [[[1, 1]]], expected: -1 },
      { name: "it starts at both ends", args: [[[2, 1, 1, 1, 2]]], expected: 2 },
      { name: "corners don't count", args: [[[2, 0], [0, 1]]], expected: -1 },
    ],
    large: () => [
      {
        name: "one long winding aisle, 500 by 500",
        args: [range(500).map((r) => range(500, (c) => (r === 0 && c === 0 ? 2 : r % 2 === 0 || c === (r % 4 === 1 ? 499 : 0) ? 1 : 0)))],
        expected: 125_249,
      },
    ],
    followUp: "Good. Now you may tell one extra person at the start. How would you pick who, so that everyone hears it soonest?",
  },
  {
    number: 23,
    id: "price-history",
    title: "Price on That Day",
    difficulty: "Medium",
    statement:
      "A shop answers complaints like \"it was cheaper last Tuesday\". For that it keeps every price an item has had.\n\nBuild the class `PriceHistory`:\n`set(item, price, day)` notes that `item` costs `price` from `day` on. For one item, days never go backwards; a second price on the same day replaces the first.\n`priceOn(item, day)` returns what the item cost on that day, or -1 if it had no price yet.\n\nItems are asked about far more often than they change, so `priceOn` has to stay quick when an item has a long history.",
    examples: [
      {
        args: { ops: ["PriceHistory", "set", "set", "priceOn", "priceOn", "priceOn"], args: [[], ["mug", 8, 3], ["mug", 6, 10], ["mug", 9], ["mug", 10], ["mug", 2]] },
        expected: [null, null, null, 8, 6, -1],
        note: "On day 9 the mug still had the price from day 3.",
      },
    ],
    constraints: ["Up to 100,000 calls", "Prices and days are 0 or more", "Item names are lower-case text"],
    call: {
      kind: "class",
      name: "PriceHistory",
      params: [],
      methods: [
        { name: "set", params: [{ name: "item", type: "String" }, { name: "price", type: "int" }, { name: "day", type: "int" }], returns: "void" },
        { name: "priceOn", params: [{ name: "item", type: "String" }, { name: "day", type: "int" }], returns: "int" },
      ],
    },
    hidden: [
      { name: "an item nobody has heard of", args: { ops: ["PriceHistory", "priceOn"], args: [[], ["lamp", 5]] }, expected: [null, -1] },
      { name: "two prices on one day", args: { ops: ["PriceHistory", "set", "set", "priceOn"], args: [[], ["cup", 4, 7], ["cup", 5, 7], ["cup", 7]] }, expected: [null, null, null, 5] },
      { name: "items don't mix", args: { ops: ["PriceHistory", "set", "set", "priceOn", "priceOn"], args: [[], ["cup", 4, 1], ["pan", 30, 2], ["cup", 9], ["pan", 1]] }, expected: [null, null, null, 4, -1] },
      { name: "long after the last change", args: { ops: ["PriceHistory", "set", "priceOn"], args: [[], ["pan", 0, 0], ["pan", 1_000_000]] }, expected: [null, null, 0] },
    ],
    large: () => {
      const n = 50_000;
      return [
        {
          name: "one item, 50,000 prices, then 50,000 questions",
          args: {
            ops: ["PriceHistory", ...range(n).map(() => "set"), ...range(n).map(() => "priceOn")],
            args: [[], ...range(n).map((i) => ["mug", i, i * 2]), ...range(n).map((i) => ["mug", 50_001 + (i % 2)])],
          },
          expected: [null, ...range(n).map(() => null), ...range(n, (i) => 25_000 + (i % 2))],
        },
      ];
    },
    followUp: "Good. Now prices for past days can be corrected later, in any order. What does that do to your class?",
  },
  {
    number: 24,
    id: "same-customer",
    title: "Same Customer Twice",
    difficulty: "Medium",
    statement:
      "After two shops merged, many customers have several accounts. There are `n` accounts, numbered 0 to n - 1. A clean-up tool found pairs that belong to the same person: `[a, b]` in `matches`. If a matches b and b matches c, all three are one person.\n\nReturn how many different people there are.",
    examples: [
      { args: [5, [[0, 1], [1, 2], [3, 4]]], expected: 2, note: "0, 1 and 2 are one person, 3 and 4 another." },
      { args: [3, []], expected: 3 },
    ],
    constraints: ["1 to 100,000 accounts", "0 to 200,000 matches, and a match can appear twice or match an account with itself"],
    call: { kind: "method", name: "countPeople", params: [{ name: "n", type: "int" }, { name: "matches", type: "int[][]" }], returns: "int" },
    hidden: [
      { name: "everyone is the same person", args: [4, [[3, 0], [1, 2], [2, 3]]], expected: 1 },
      { name: "matches that go in a circle", args: [4, [[0, 1], [1, 2], [2, 0]]], expected: 2 },
      { name: "a match given twice, both ways round", args: [3, [[0, 1], [1, 0]]], expected: 2 },
      { name: "an account matched with itself", args: [2, [[1, 1]]], expected: 2 },
      { name: "two groups joined at the end", args: [6, [[0, 1], [2, 3], [4, 5], [3, 4], [1, 2]]], expected: 1 },
    ],
    large: () => [
      { name: "100,000 accounts matched in a chain", args: [100_000, range(99_999).map((i) => [99_998 - i, 99_999 - i])], expected: 1 },
    ],
    followUp: "Good. Now matches come in one at a time, and support asks all day whether two accounts are the same person. How does yours hold up?",
  },
  {
    number: 25,
    id: "search-suggestions",
    title: "Finish My Search",
    difficulty: "Medium",
    statement:
      "A recipe site suggests searches while people type.\n\nBuild the class `Suggestions`:\n`Suggestions(searches)` gets every search the site knows, in no particular order and all different.\n`suggest(typed)` returns the searches that start with `typed`, alphabetically, and never more than three.\n\n`suggest` runs at every keystroke, so it has to be quick however many searches there are. Building the list once may take longer.",
    examples: [
      {
        args: { ops: ["Suggestions", "suggest", "suggest", "suggest"], args: [[["pasta", "pancake", "pan pizza", "paella", "soup"]], ["pa"], ["pan"], ["x"]] },
        expected: [null, ["paella", "pan pizza", "pancake"], ["pan pizza", "pancake"], []],
        note: "A space comes before every letter.",
      },
    ],
    constraints: ["1 to 50,000 searches of 1 to 30 characters", "Lower-case letters and spaces only", "`typed` has at least one character", "Up to 10,000 calls"],
    call: {
      kind: "class",
      name: "Suggestions",
      params: [{ name: "searches", type: "String[]" }],
      methods: [{ name: "suggest", params: [{ name: "typed", type: "String" }], returns: "List<String>" }],
    },
    hidden: [
      { name: "a whole search typed out", args: { ops: ["Suggestions", "suggest"], args: [[["rice", "rice cake", "ric"]], ["rice"]] }, expected: [null, ["rice", "rice cake"]] },
      { name: "typed more than any search has", args: { ops: ["Suggestions", "suggest"], args: [[["egg"]], ["eggs"]] }, expected: [null, []] },
      { name: "past the end of the alphabet", args: { ops: ["Suggestions", "suggest", "suggest"], args: [[["ham", "tea"]], ["z"], ["a"]] }, expected: [null, [], []] },
      { name: "more than three match", args: { ops: ["Suggestions", "suggest"], args: [[["be", "bd", "bc", "bb", "ba"]], ["b"]] }, expected: [null, ["ba", "bb", "bc"]] },
    ],
    large: () => {
      const word = (i: number) => `slow cooked ${String(i).padStart(5, "0").replace(/\d/g, (d) => "abcdefghij"[Number(d)])}`;
      const n = 50_000;
      return [
        {
          name: "50,000 searches that start the same, 10,000 keystrokes",
          args: { ops: ["Suggestions", ...range(10_000).map(() => "suggest")], args: [[range(n).map((i) => word(n - 1 - i))], ...range(10_000).map((i) => [word(40_000 + i).slice(0, -1)])] },
          expected: [null, ...range(10_000).map((i) => { const first = Math.floor((40_000 + i) / 10) * 10; return [word(first), word(first + 1), word(first + 2)]; })],
        },
      ];
    },
    followUp: "Nice. Now the most popular matches should come first instead of the alphabetical ones, and popularity changes every hour. What would you change?",
  },
  {
    number: 26,
    id: "message-quota",
    title: "Message Quota",
    difficulty: "Medium",
    statement:
      "A text message service stops customers from sending too much at once. Each may send at most `limit` messages within any `window` seconds.\n\nBuild the class `MessageQuota`:\n`MessageQuota(limit, window)` sets the rule for everybody.\n`send(customer, second)` returns `true` if the message may go out, and `false` if that customer already had `limit` messages go out in the last `window` seconds. A message at second 10 with a window of 5 no longer counts at second 15. Messages that were refused don't count.\n\nSeconds never go backwards.",
    examples: [
      {
        args: { ops: ["MessageQuota", "send", "send", "send", "send", "send"], args: [[2, 10], ["ana", 1], ["ana", 4], ["ana", 9], ["bo", 9], ["ana", 11]] },
        expected: [null, true, true, false, true, true],
        note: "At second 11, Ana's first message no longer counts.",
      },
    ],
    constraints: ["limit and window are at least 1", "Up to 100,000 calls", "Customer names are lower-case text"],
    call: {
      kind: "class",
      name: "MessageQuota",
      params: [{ name: "limit", type: "int" }, { name: "window", type: "int" }],
      methods: [{ name: "send", params: [{ name: "customer", type: "String" }, { name: "second", type: "int" }], returns: "boolean" }],
    },
    hidden: [
      { name: "refused messages don't count", args: { ops: ["MessageQuota", "send", "send", "send", "send"], args: [[1, 5], ["ana", 0], ["ana", 3], ["ana", 4], ["ana", 5]] }, expected: [null, true, false, false, true] },
      { name: "several in the same second", args: { ops: ["MessageQuota", "send", "send", "send"], args: [[2, 1], ["bo", 7], ["bo", 7], ["bo", 7]] }, expected: [null, true, true, false] },
      {
        name: "a burst across the edge of a window",
        args: { ops: ["MessageQuota", "send", "send", "send", "send", "send"], args: [[2, 10], ["cy", 8], ["cy", 9], ["cy", 10], ["cy", 17], ["cy", 18]] },
        expected: [null, true, true, false, false, true],
      },
      { name: "customers don't share", args: { ops: ["MessageQuota", "send", "send", "send"], args: [[1, 100], ["ana", 1], ["bo", 1], ["ana", 2]] }, expected: [null, true, true, false] },
    ],
    large: () => {
      const n = 100_000;
      return [
        {
          name: "100,000 messages from one customer",
          args: { ops: ["MessageQuota", ...range(n).map(() => "send")], args: [[50_000, 1_000_000], ...range(n).map((i) => ["ana", i])] },
          expected: [null, ...range(n).map((i) => i < 50_000)],
        },
      ];
    },
    followUp: "Good. Now this runs on ten servers, and a customer's messages can land on any of them. What stops working?",
  },
  {
    number: 27,
    id: "best-round",
    title: "Best Round",
    difficulty: "Medium",
    statement:
      "A quiz is played as a tree. The first question is `root`. A right answer leads to the `left` question and a wrong one to the `right`; where there's no further question, the quiz ends. Each question is worth some points, and trick questions are worth less than nothing. Round 1 is the first question, round 2 the questions right after it, and so on.\n\nReturn the round whose questions are worth the most points together. If rounds tie, return the earliest.",
    examples: [
      { args: [[5, 4, 3, 1, null, null, 2]], expected: 2, note: "The rounds are worth 5, 7 and 3." },
      { args: [[-3]], expected: 1 },
    ],
    constraints: ["1 to 50,000 questions", "Points are from -10,000 to 10,000", "At most 1,000 rounds"],
    call: { kind: "method", name: "bestRound", params: [{ name: "root", type: "TreeNode" }], returns: "int" },
    hidden: [
      { name: "every round costs points", args: [[-9, -2, -3, -8]], expected: 2 },
      { name: "a tie", args: [[4, 1, 3]], expected: 1 },
      { name: "the last round is best", args: [[1, 1, 1, null, null, 20, 5]], expected: 3 },
      { name: "a big question in a poor round", args: [[10, 50, -45, 6, 6]], expected: 3 },
      { name: "a full quiz of 32,767 questions", args: [range(32_767, () => 1)], expected: 15 },
    ],
    followUp: "Good. Now I'd like the most points one player can collect from the first question to an end. What changes?",
  },
  {
    number: 28,
    id: "typo-distance",
    title: "How Bad Is the Typo?",
    difficulty: "Medium",
    statement:
      "A spelling checker rates how far a typed word is from the right one. One step is adding a letter, dropping a letter or swapping one letter for another.\n\nGiven the words `typed` and `right`, return the smallest number of steps that turn one into the other.",
    examples: [
      { args: ["recieve", "receive"], expected: 2, note: "Swap the i for an e, and the e for an i." },
      { args: ["cat", "chart"], expected: 2, note: "Add an h and an r." },
    ],
    constraints: ["Each word has 0 to 2,000 lower-case letters"],
    call: { kind: "method", name: "steps", params: [{ name: "typed", type: "String" }, { name: "right", type: "String" }], returns: "int" },
    hidden: [
      { name: "the same word", args: ["same", "same"], expected: 0 },
      { name: "nothing typed", args: ["", "word"], expected: 4 },
      { name: "nothing in common", args: ["abc", "xy"], expected: 3 },
      { name: "one letter too many at the front", args: ["xabcdef", "abcdef"], expected: 1 },
      { name: "a drop and an add beat many swaps", args: ["abcdef", "bcdefa"], expected: 2 },
    ],
    large: () => [{ name: "2,000 letters each", args: ["a".repeat(2000), "b".repeat(2000)], expected: 2000 }],
    followUp: "Nice. Now you check one typed word against a hundred thousand right ones, and only care about those within two steps. How would you avoid most of the work?",
  },
  {
    number: 29,
    id: "fair-price",
    title: "Fair Price",
    difficulty: "Hard",
    statement:
      "A second-hand site shows the fair price of a phone: the middle one of all sale prices so far, when they're put in order. With an even number of sales, it's the average of the two in the middle.\n\nBuild the class `FairPrice`:\n`sold(price)` adds a sale.\n`fair()` returns the fair price right now. It's only called after at least one sale.\n\nSales and questions come in all day, so both have to stay quick as the sales add up.",
    examples: [
      {
        args: { ops: ["FairPrice", "sold", "fair", "sold", "fair", "sold", "fair"], args: [[], [200], [], [100], [], [400], []] },
        expected: [null, null, 200, null, 150, null, 200],
        note: "With two sales, it's halfway between 100 and 200.",
      },
    ],
    constraints: ["Up to 120,000 calls", "Prices are from 0 to 2,000,000,000"],
    call: {
      kind: "class",
      name: "FairPrice",
      params: [],
      methods: [
        { name: "sold", params: [{ name: "price", type: "int" }], returns: "void" },
        { name: "fair", params: [], returns: "double" },
      ],
    },
    hidden: [
      { name: "the average isn't a whole number", args: { ops: ["FairPrice", "sold", "sold", "fair"], args: [[], [5], [8], []] }, expected: [null, null, null, 6.5] },
      { name: "very high prices", args: { ops: ["FairPrice", "sold", "sold", "fair"], args: [[], [2_000_000_000], [1_999_999_998], []] }, expected: [null, null, null, 1_999_999_999] },
      { name: "the same price again and again", args: { ops: ["FairPrice", "sold", "sold", "sold", "fair"], args: [[], [7], [7], [7], []] }, expected: [null, null, null, null, 7] },
      { name: "asking twice changes nothing", args: { ops: ["FairPrice", "sold", "sold", "sold", "fair", "fair"], args: [[], [3], [1], [2], [], []] }, expected: [null, null, null, null, 2, 2] },
    ],
    large: () => {
      const n = 60_000;
      return [
        {
          name: "60,000 sales, a question after each",
          args: { ops: ["FairPrice", ...range(n).flatMap(() => ["sold", "fair"])], args: [[], ...range(n).flatMap((i) => [[n - i], []])] },
          expected: [null, ...range(n).flatMap((i) => [null, n - i / 2])],
        },
      ];
    },
    followUp: "Good. Now only the sales of the last thirty days should count. What's hard about that, and what would you do?",
  },
  {
    number: 30,
    id: "after-the-rain",
    title: "After the Rain",
    difficulty: "Hard",
    statement:
      "Seen from the side, a row of flat roofs has the heights in `roofs`, each one metre wide. After heavy rain, water stands wherever there's something higher on both sides, right up to the lower of the two edges. At the ends of the row it runs off.\n\nReturn how much water stays, counted in squares of one metre by one metre.",
    examples: [
      { args: [[3, 0, 2, 0, 4]], expected: 7, note: "3 on the second roof, 1 on the third and 3 on the fourth." },
      { args: [[1, 2, 3]], expected: 0, note: "It all runs off." },
    ],
    constraints: ["1 to 200,001 roofs", "Heights are from 0 to 1,000,000", "The answer can be too big for an int"],
    call: { kind: "method", name: "waterLeft", params: [{ name: "roofs", type: "int[]" }], returns: "long" },
    hidden: [
      { name: "a single roof", args: [[5]], expected: 0 },
      { name: "all the same height", args: [[4, 4, 4]], expected: 0 },
      { name: "a low edge on the right", args: [[9, 1, 1, 2]], expected: 2 },
      { name: "a pool inside a bigger pool", args: [[6, 2, 4, 1, 5]], expected: 8 },
      { name: "a peak in the middle", args: [[2, 0, 9, 0, 3]], expected: 5 },
    ],
    large: () => [{ name: "200,001 roofs in one big valley", args: [range(200_001, (i) => Math.abs(i - 100_000))], expected: 10_000_000_000 }],
    followUp: "Nice. Now it's a whole block of roofs, a grid instead of a row. Why doesn't the same idea carry over?",
  },
];

export function findProblem(id: string | undefined): BuiltInProblem | undefined {
  return [...PROBLEMS, ...DESIGN_PROBLEMS].find((p) => p.id === id);
}

/** The tests that only count, with the large ones made on the spot. */
export function hiddenTests(problem: CodingProblem): CodingTest[] {
  return [...problem.hidden, ...(findProblem(problem.id)?.large?.() ?? [])];
}
