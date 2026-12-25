// The built-in low-level design problems. The candidate designs the classes; the tests
// only use one front class, so everything behind it can be named and split as they like.
// The systems are interview classics; the wording, rules and tests are our own.
// test/fixtures/designs holds two very different designs for each, which both have to pass.
//
// To add one, see "Adding a low-level design problem" in CONTRIBUTING.md.

import type { CodingProblem, CodingTest, DesignChange } from "../../../entities/coding";
import type { BuiltInProblem } from "./problems";

export type DesignProblem = BuiltInProblem & { change: DesignChange; judgeNotes: string[] };

type Step = [method: string, args: unknown[], gives: unknown];

/** One test: builds the front class, then makes these calls on it, each with what it should give back. */
function calls(front: string, name: string | undefined, built: unknown[], steps: Step[]): CodingTest {
  return {
    ...(name && { name }),
    args: { ops: [front, ...steps.map(([method]) => method)], args: [built, ...steps.map(([, args]) => args)] },
    expected: [null, ...steps.map(([, , gives]) => gives)],
  };
}

const lot = (name: string | undefined, spots: [small: number, medium: number, large: number], ...steps: Step[]) => calls("ParkingLot", name, spots, steps);

/** The rules about spots, which stay the same when the prices change. `short` is what a car pays for a few minutes. */
const parkingSpots = (short: number): CodingTest[] => [
  lot("the smallest size that fits, then the next one", [1, 1, 1], ["enter", ["B1", "motorcycle", 0], "S1"], ["enter", ["B2", "motorcycle", 1], "M1"], ["enter", ["B3", "motorcycle", 2], "L1"], ["enter", ["B4", "motorcycle", 3], "FULL"]),
  lot("a car can't use a small spot", [2, 0, 0], ["enter", ["C1", "car", 0], "FULL"], ["free", ["small"], 2]),
  lot("a truck only fits a large spot", [1, 3, 1], ["enter", ["T1", "truck", 0], "L1"], ["enter", ["T2", "truck", 5], "FULL"], ["free", ["medium"], 3]),
  lot("the lowest number first, also after someone left", [0, 3, 0], ["enter", ["C1", "car", 0], "M1"], ["enter", ["C2", "car", 0], "M2"], ["enter", ["C3", "car", 0], "M3"], ["leave", ["C2", 10], short], ["leave", ["C1", 20], short], ["enter", ["C4", "car", 30], "M1"], ["enter", ["C5", "car", 30], "M2"]),
  lot("a plate that's already inside takes no second spot", [0, 2, 0], ["enter", ["C1", "car", 0], "M1"], ["enter", ["C1", "car", 5], "ALREADY IN"], ["free", ["medium"], 1]),
  lot("leaving twice", [0, 1, 0], ["enter", ["C1", "car", 0], "M1"], ["leave", ["C1", 10], short], ["leave", ["C1", 11], -1], ["free", ["medium"], 1]),
];

const vending = (name: string | undefined, coins: [ones: number, twos: number, fives: number, tens: number], ...steps: Step[]) => calls("VendingMachine", name, coins, steps);

/** Paying with coins, which stays the same when cards come in. */
const payingWithCoins: CodingTest[] = [
  vending("change comes biggest coin first", [5, 5, 5, 5], ["stock", ["A1", "Water", 12, 3], 3], ["insert", ["10"], 10], ["insert", ["10"], 20], ["choose", ["A1"], "Water 5 2 1"], ["cancel", [], ""]),
  vending("the coins just put in can be used as change", [0, 0, 0, 0], ["stock", ["A1", "Gum", 5, 1], 1], ["insert", ["5"], 5], ["insert", ["2"], 7], ["choose", ["A1"], "Gum 2"]),
  vending("no exact change leaves the money and the product where they are", [0, 0, 0, 0], ["stock", ["A1", "Gum", 3, 1], 1], ["stock", ["A2", "Bar", 5, 1], 1], ["insert", ["5"], 5], ["choose", ["A1"], "NO CHANGE"], ["choose", ["A2"], "Bar"], ["choose", ["A1"], "NOT ENOUGH"]),
  vending("change goes by the rule, even where other coins would have worked", [0, 3, 1, 0], ["stock", ["A1", "Gum", 4, 1], 1], ["insert", ["10"], 10], ["choose", ["A1"], "NO CHANGE"], ["cancel", [], "10"]),
  vending("a coin that went out as change is gone", [0, 1, 0, 0], ["stock", ["A1", "Gum", 8, 2], 2], ["insert", ["10"], 10], ["choose", ["A1"], "Gum 2"], ["insert", ["10"], 10], ["choose", ["A1"], "NO CHANGE"]),
  vending("cancelling gives the same coins back, once", [9, 9, 9, 9], ["insert", ["1"], 1], ["insert", ["5"], 6], ["insert", ["1"], 7], ["cancel", [], "5 1 1"], ["cancel", [], ""]),
  vending("a coin it doesn't know changes nothing", [0, 0, 0, 0], ["insert", ["3"], 0], ["insert", ["2"], 2], ["insert", ["20"], 2], ["cancel", [], "2"]),
  vending("sold out comes before not enough", [0, 0, 0, 0], ["stock", ["A1", "Water", 5, 1], 1], ["insert", ["5"], 5], ["choose", ["A1"], "Water"], ["choose", ["A1"], "SOLD OUT"], ["choose", ["B9"], "SOLD OUT"]),
  vending("filling up adds to what's there, and another product replaces it", [0, 0, 0, 0], ["stock", ["A1", "Water", 5, 2], 2], ["stock", ["A1", "Water", 7, 3], 5], ["insert", ["5"], 5], ["choose", ["A1"], "NOT ENOUGH"], ["insert", ["2"], 7], ["choose", ["A1"], "Water"], ["stock", ["A1", "Juice", 9, 1], 1]),
];

const library = (name: string | undefined, ...steps: Step[]) => calls("Library", name, [], steps);

/** Limits, copies and the queue, which stay the same when each card gets its own terms. */
const lending: CodingTest[] = [
  library("a standard card holds two books, a student card four", ["join", ["ana", "standard"], true], ["join", ["ben", "student"], true], ["add", ["Emma", 9], 9], ["add", ["Dune", 9], 9], ["add", ["Ulysses", 9], 9], ["add", ["Heidi", 9], 9], ["add", ["Momo", 9], 9], ["borrow", ["ana", "Emma", 1], "DUE 15"], ["borrow", ["ana", "Dune", 1], "DUE 15"], ["borrow", ["ana", "Ulysses", 1], "LIMIT"], ["giveBack", ["ana", "Emma", 2], 0], ["borrow", ["ana", "Ulysses", 3], "DUE 17"]),
  library("joining twice changes nothing", ["join", ["ana", "standard"], true], ["join", ["ana", "student"], false], ["add", ["Emma", 1], 1], ["add", ["Dune", 1], 1], ["add", ["Heidi", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ana", "Dune", 0], "DUE 14"], ["borrow", ["ana", "Heidi", 0], "LIMIT"]),
  library("a returned copy is kept for the first in the queue", ["join", ["ana", "standard"], true], ["join", ["ben", "standard"], true], ["join", ["cem", "standard"], true], ["add", ["Emma", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ben", "Emma", 1], "WAITING 1"], ["borrow", ["cem", "Emma", 2], "WAITING 2"], ["giveBack", ["ana", "Emma", 3], 0], ["borrow", ["cem", "Emma", 4], "WAITING 1"], ["borrow", ["ben", "Emma", 5], "DUE 19"]),
  library("whoever gave it back joins the end of the queue", ["join", ["ana", "standard"], true], ["join", ["ben", "standard"], true], ["add", ["Emma", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ben", "Emma", 1], "WAITING 1"], ["giveBack", ["ana", "Emma", 2], 0], ["borrow", ["ana", "Emma", 2], "WAITING 1"]),
  library("asking again keeps your place", ["join", ["ana", "standard"], true], ["join", ["ben", "standard"], true], ["join", ["cem", "standard"], true], ["add", ["Emma", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ben", "Emma", 1], "WAITING 1"], ["borrow", ["cem", "Emma", 1], "WAITING 2"], ["borrow", ["ben", "Emma", 2], "WAITING 1"], ["borrow", ["cem", "Emma", 2], "WAITING 2"]),
  library("new copies go to the queue first", ["join", ["ana", "standard"], true], ["join", ["ben", "standard"], true], ["join", ["cem", "standard"], true], ["add", ["Emma", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ben", "Emma", 0], "WAITING 1"], ["add", ["Emma", 1], 2], ["borrow", ["cem", "Emma", 1], "WAITING 1"], ["borrow", ["ben", "Emma", 1], "DUE 15"]),
  library("at the limit you can't join a queue, and a kept copy stays yours", ["join", ["ana", "standard"], true], ["join", ["ben", "standard"], true], ["add", ["Emma", 1], 1], ["add", ["Dune", 2], 2], ["add", ["Heidi", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ben", "Emma", 0], "WAITING 1"], ["borrow", ["ben", "Dune", 0], "DUE 14"], ["borrow", ["ben", "Heidi", 0], "DUE 14"], ["giveBack", ["ana", "Emma", 1], 0], ["borrow", ["ben", "Emma", 1], "LIMIT"], ["borrow", ["ana", "Heidi", 1], "WAITING 1"], ["giveBack", ["ben", "Dune", 2], 0], ["borrow", ["ben", "Emma", 2], "DUE 16"]),
  library("one copy of a book each, and only what you hold comes back", ["join", ["ana", "standard"], true], ["join", ["ben", "standard"], true], ["add", ["Emma", 2], 2], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ana", "Emma", 1], "HAS IT"], ["giveBack", ["ben", "Emma", 1], -1], ["giveBack", ["ana", "Emma", 2], 0], ["giveBack", ["ana", "Emma", 3], -1], ["borrow", ["ben", "Emma", 3], "DUE 17"]),
  library("a day late on a standard card, and right on time", ["join", ["ana", "standard"], true], ["add", ["Emma", 1], 1], ["add", ["Dune", 1], 1], ["borrow", ["ana", "Emma", 10], "DUE 24"], ["borrow", ["ana", "Dune", 10], "DUE 24"], ["giveBack", ["ana", "Emma", 24], 0], ["giveBack", ["ana", "Dune", 25], 5]),
];

const quota = (name: string | undefined, built: [perCustomer: number, overall: number, seconds: number], ...steps: Step[]) => calls("Quota", name, built, steps);

/** The shared limit and the customers without one of their own, which stay the same when others are counted in a new way. */
const countingInPeriods: CodingTest[] = [
  quota("everyone starts again with the next period", [2, 10, 60], ["allow", ["ana", 58], true], ["allow", ["ana", 59], true], ["allow", ["ana", 59], false], ["allow", ["ana", 60], true], ["left", ["ana", 60], 1], ["left", ["ana", 200], 2]),
  quota("customers don't use up each other's calls", [1, 10, 10], ["allow", ["ana", 0], true], ["allow", ["ben", 0], true], ["allow", ["ana", 1], false], ["left", ["ben", 1], 0], ["left", ["cem", 1], 1]),
  quota("the shared limit stops everyone", [5, 3, 10], ["allow", ["ana", 0], true], ["allow", ["ben", 1], true], ["allow", ["cem", 2], true], ["allow", ["dan", 3], false], ["left", ["ana", 3], 0], ["allow", ["dan", 10], true]),
  quota("a call its own limit refuses takes nothing from the shared one", [1, 3, 10], ["allow", ["ana", 0], true], ["allow", ["ana", 1], false], ["allow", ["ana", 2], false], ["allow", ["ben", 3], true], ["allow", ["cem", 4], true], ["allow", ["dan", 5], false]),
  quota("a call the shared limit refuses takes nothing from the customer", [2, 1, 10], ["allow", ["ana", 0], true], ["allow", ["ben", 1], false], ["left", ["ben", 1], 0], ["allow", ["ben", 10], true], ["left", ["ben", 10], 0], ["allow", ["ana", 20], true]),
  quota("what's left is the smaller of the two", [4, 5, 10], ["allow", ["ana", 0], true], ["left", ["ana", 0], 3], ["allow", ["ben", 0], true], ["allow", ["ben", 0], true], ["left", ["ana", 0], 2], ["left", ["cem", 0], 2]),
  quota("a limit of its own, also a lower one", [2, 10, 10], ["setLimit", ["big", 4], null], ["setLimit", ["tiny", 1], null], ["left", ["big", 0], 4], ["allow", ["tiny", 0], true], ["allow", ["tiny", 0], false], ["left", ["ana", 0], 2]),
  quota("asking what's left uses nothing", [1, 1, 5], ["left", ["ana", 0], 1], ["left", ["ana", 1], 1], ["allow", ["ana", 2], true], ["left", ["ana", 2], 0]),
];

const elevators = (name: string | undefined, built: [count: number, floors: number], ...steps: Step[]) => calls("Elevators", name, built, steps);

/** Rides that never get to the last elevator, which becomes an express. */
const ordinaryRides: CodingTest[] = [
  elevators("a stop takes one step, and so does each floor", [2, 6], ["request", [0, 2], 1], ["step", [1], 1], ["floor", [1], 0], ["step", [1], 1], ["floor", [1], 1], ["step", [1], 1], ["floor", [1], 2], ["step", [1], 0], ["floor", [1], 2]),
  elevators("nothing to do, nothing moves", [2, 5], ["step", [10], 0], ["floor", [1], 0], ["floor", [2], 0], ["request", [0, 1], 1], ["step", [50], 0], ["floor", [1], 1]),
];

export const DESIGN_PROBLEMS: DesignProblem[] = [
  {
    number: 1,
    id: "parking-lot",
    title: "Parking Lot",
    difficulty: "Medium",
    statement: `A car park with one floor wants its own software. Design it and build it so that a colleague could take it over next month and keep adding to it.

The tests only use the class \`ParkingLot\`. Everything behind it is up to you: which classes there are, what they're called and what each one takes care of.

\`ParkingLot(small, medium, large)\` says how many spots there are of each size. Spots are numbered from 1 within their size: S1, S2, M1, L1 and so on.
\`enter(plate, vehicle, minute)\` parks a vehicle and returns the name of its spot. It returns "FULL" if no free spot fits, and "ALREADY IN" if that plate is already inside.
\`leave(plate, minute)\` frees the spot and returns the fee, or -1 if that plate isn't inside.
\`free(size)\` returns how many spots of that size are free.

A motorcycle fits any spot, a car needs a medium or large one, and a truck needs a large one. A vehicle gets the smallest size that fits it, and the lowest free number in that size.

Parking costs 20 for each hour that has started, and at least one hour.`,
    examples: [
      {
        ...lot(undefined, [1, 1, 1], ["enter", ["KA-01", "car", 0], "M1"], ["enter", ["KA-02", "car", 10], "L1"], ["enter", ["KA-03", "truck", 15], "FULL"], ["free", ["small"], 1]),
        note: "The second car takes the large spot, so there's no room for the truck.",
      },
      {
        ...lot(undefined, [0, 1, 0], ["enter", ["KA-01", "car", 5], "M1"], ["leave", ["KA-01", 70], 40], ["leave", ["KA-01", 71], -1]),
        note: "65 minutes is two started hours.",
      },
    ],
    constraints: [
      'Sizes are "small", "medium" and "large"; vehicles are "motorcycle", "car" and "truck"',
      "Minutes are whole numbers counted from opening, and never go backwards",
      "Up to 1,000 spots, all in memory; the tests make one call at a time",
      "Keep everything in this one file",
    ],
    call: {
      kind: "class",
      name: "ParkingLot",
      params: [{ name: "small", type: "int" }, { name: "medium", type: "int" }, { name: "large", type: "int" }],
      methods: [
        { name: "enter", params: [{ name: "plate", type: "String" }, { name: "vehicle", type: "String" }, { name: "minute", type: "int" }], returns: "String" },
        { name: "leave", params: [{ name: "plate", type: "String" }, { name: "minute", type: "int" }], returns: "int" },
        { name: "free", params: [{ name: "size", type: "String" }], returns: "int" },
      ],
    },
    hidden: [
      ...parkingSpots(20),
      lot("exactly one hour, and one minute more", [0, 2, 0], ["enter", ["C1", "car", 0], "M1"], ["enter", ["C2", "car", 0], "M2"], ["leave", ["C1", 60], 20], ["leave", ["C2", 61], 40]),
      lot("leaving in the same minute still costs an hour", [0, 1, 0], ["enter", ["C1", "car", 7], "M1"], ["leave", ["C1", 7], 20]),
      lot("coming back later starts a new stay", [0, 1, 0], ["enter", ["C1", "car", 0], "M1"], ["leave", ["C1", 130], 60], ["enter", ["C1", "car", 500], "M1"], ["leave", ["C1", 510], 20]),
    ],
    followUp:
      "Okay, let me bring in a change. The owner has new prices: the first hour is free now, and every kind of vehicle has its own rate. The details are on your screen, above the question. Before you touch the code, tell me which parts of your design this affects.",
    change: {
      statement: `The owner has new prices, and expects to change them again next season.

The first 60 minutes are free. After that, each hour that has started costs 10 for a motorcycle, 20 for a car and 50 for a truck, whatever size of spot it's in.

Everything else stays as it is, and so do the methods of \`ParkingLot\`. The tests now check the new prices.`,
      examples: [
        {
          ...lot(undefined, [0, 1, 1], ["enter", ["KA-01", "car", 0], "M1"], ["enter", ["KA-02", "truck", 0], "L1"], ["leave", ["KA-01", 60], 0], ["leave", ["KA-02", 130], 100]),
          note: "The truck pays for the 70 minutes after its free hour: two started hours at 50.",
        },
      ],
      hidden: [
        ...parkingSpots(0),
        lot("one minute over the free hour", [1, 1, 1], ["enter", ["B1", "motorcycle", 0], "S1"], ["enter", ["C1", "car", 0], "M1"], ["enter", ["T1", "truck", 0], "L1"], ["leave", ["B1", 61], 10], ["leave", ["C1", 61], 20], ["leave", ["T1", 61], 50]),
        lot("a motorcycle in a large spot pays its own price", [0, 0, 1], ["enter", ["B1", "motorcycle", 10], "L1"], ["leave", ["B1", 200], 30]),
        lot("exactly two hours, and one minute more", [0, 2, 0], ["enter", ["C1", "car", 0], "M1"], ["enter", ["C2", "car", 0], "M2"], ["leave", ["C1", 120], 20], ["leave", ["C2", 121], 40]),
        lot("the free hour starts again on the next visit", [0, 1, 0], ["enter", ["C1", "car", 0], "M1"], ["leave", ["C1", 90], 20], ["enter", ["C1", "car", 100], "M1"], ["leave", ["C1", 160], 0]),
      ],
    },
    judgeNotes: [
      "What a stay costs is worked out in one place, apart from finding a spot, so new prices don't touch parking.",
      "Which vehicle fits which size is one rule in one place, not repeated in if-chains or strings all over.",
      "Someone clearly owns whether a spot is taken, and nobody else can change it behind its back.",
      "A stay (vehicle, spot, time of entry) is a thing of its own, and not three maps that have to be kept in step.",
      "ParkingLot coordinates and holds no pricing or fitting rules itself.",
      "In the change, the price belongs to the kind of vehicle, not to the size of the spot.",
      "Two cars at two gates: choosing a spot and taking it has to be one step.",
    ],
  },
  {
    number: 2,
    id: "vending-machine",
    title: "Vending Machine",
    difficulty: "Medium",
    statement: `An office is getting its own snack machine, and needs the software that runs it. Design it and build it so that a colleague could take it over next month and keep adding to it.

The tests only use the class \`VendingMachine\`. Everything behind it is up to you: which classes there are, what they're called and what each one takes care of.

\`VendingMachine(ones, twos, fives, tens)\` says how many coins of 1, 2, 5 and 10 are in the machine at the start, for giving change.
\`stock(slot, product, price, count)\` puts that many of a product in a slot and returns how many are in it now. If the same product is there already, the count is added and the new price holds. Another product replaces what was there.
\`insert(money)\` takes one coin, written as "1", "2", "5" or "10", and returns how much has been put in so far. Anything else falls through and changes nothing.
\`choose(slot)\` sells one product and returns its name, followed by the change, like "Water 5 2".
\`cancel()\` gives back the coins that were put in, biggest first, like "10 1 1". It returns "" if there are none.

\`choose\` checks in this order: "SOLD OUT" if there's nothing in that slot, "NOT ENOUGH" if the price is higher than what was put in, and "NO CHANGE" if the change can't be given. After any of these nothing has changed, so the person can choose something else, add a coin or cancel.

Change is given biggest coin first: as many of the 10s as fit, then of the 5s, the 2s and the 1s. If that doesn't come out exactly, it can't be given. The coins just put in can be used as well.`,
    examples: [
      {
        ...vending(undefined, [2, 2, 2, 0], ["stock", ["A1", "Crisps", 7, 5], 5], ["insert", ["5"], 5], ["choose", ["A1"], "NOT ENOUGH"], ["insert", ["5"], 10], ["choose", ["A1"], "Crisps 2 1"]),
        note: "Three back: one 2 and one 1.",
      },
      {
        ...vending(undefined, [0, 0, 0, 0], ["stock", ["B2", "Gum", 4, 1], 1], ["insert", ["10"], 10], ["choose", ["B2"], "NO CHANGE"], ["cancel", [], "10"]),
        note: "The only coin in the machine is the 10 that was just put in.",
      },
    ],
    constraints: [
      "Prices and counts are whole numbers, from 1 to 1,000",
      "Slots and products are short texts without spaces",
      "One person uses the machine at a time; the tests make one call at a time",
      "Keep everything in this one file",
    ],
    call: {
      kind: "class",
      name: "VendingMachine",
      params: [{ name: "ones", type: "int" }, { name: "twos", type: "int" }, { name: "fives", type: "int" }, { name: "tens", type: "int" }],
      methods: [
        { name: "stock", params: [{ name: "slot", type: "String" }, { name: "product", type: "String" }, { name: "price", type: "int" }, { name: "count", type: "int" }], returns: "int" },
        { name: "insert", params: [{ name: "money", type: "String" }], returns: "int" },
        { name: "choose", params: [{ name: "slot", type: "String" }], returns: "String" },
        { name: "cancel", params: [], returns: "String" },
      ],
    },
    hidden: [
      ...payingWithCoins,
      vending("it doesn't take a card", [0, 0, 0, 0], ["stock", ["A1", "Water", 5, 1], 1], ["insert", ["card"], 0], ["choose", ["A1"], "NOT ENOUGH"]),
    ],
    followUp:
      "Okay, let me bring in a change. The machine gets a card reader, so people can pay with coins or with a card. The details are on your screen, above the question. Before you touch the code, tell me which parts of your design this affects.",
    change: {
      statement: `The machine gets a card reader.

\`insert("card")\` is someone holding a card to it. If there are coins in, the card is ignored and \`insert\` returns their amount as before. Otherwise it returns 0, and the card pays for the next product: \`choose\` sells it for its price and returns only the name, since there's no change. "SOLD OUT" stays as it is, and the card can still pay for something else.

While a card is waiting, coins fall through and \`insert\` returns 0. The card is done after one product, or when someone cancels, which returns "".

Everything else stays as it is, and so do the methods of \`VendingMachine\`.`,
      examples: [
        {
          ...vending(undefined, [0, 0, 0, 0], ["stock", ["A1", "Crisps", 7, 2], 2], ["insert", ["card"], 0], ["choose", ["A1"], "Crisps"], ["choose", ["A1"], "NOT ENOUGH"]),
          note: "The card paid for one. The next person has to pay again.",
        },
      ],
      hidden: [
        ...payingWithCoins,
        vending("a card is ignored when coins are in", [0, 0, 0, 0], ["stock", ["A1", "Water", 5, 2], 2], ["insert", ["2"], 2], ["insert", ["card"], 2], ["choose", ["A1"], "NOT ENOUGH"], ["cancel", [], "2"]),
        vending("coins fall through while a card is waiting", [0, 0, 0, 0], ["stock", ["A1", "Water", 5, 2], 2], ["insert", ["card"], 0], ["insert", ["10"], 0], ["choose", ["A1"], "Water"], ["insert", ["2"], 2], ["cancel", [], "2"]),
        vending("cancelling lets go of the card", [0, 0, 0, 0], ["stock", ["A1", "Water", 5, 2], 2], ["insert", ["card"], 0], ["cancel", [], ""], ["choose", ["A1"], "NOT ENOUGH"], ["insert", ["5"], 5], ["choose", ["A1"], "Water"]),
        vending("sold out doesn't use up the card", [0, 0, 0, 0], ["stock", ["A1", "Water", 5, 1], 1], ["insert", ["card"], 0], ["choose", ["B1"], "SOLD OUT"], ["choose", ["A1"], "Water"], ["insert", ["card"], 0], ["choose", ["A1"], "SOLD OUT"]),
        vending("a card needs no change in the machine, and brings none", [0, 0, 0, 0], ["stock", ["A1", "Water", 9, 3], 3], ["insert", ["card"], 0], ["choose", ["A1"], "Water"], ["insert", ["10"], 10], ["choose", ["A1"], "NO CHANGE"]),
      ],
    },
    judgeNotes: [
      "Counting out change is a job of its own, apart from selling, and works on the coins alone.",
      "Checking whether change can be given and really giving it are kept apart, so a refused sale leaves no trace.",
      "What's in a slot (product, price, count) is one thing, and not three maps that have to be kept in step.",
      "The coins this person put in are told apart from the coins that belong to the machine, or a cancel can't be right.",
      "In the change, how someone pays has one home: whether there's enough, what comes back and what cancelling does. Checks for a card spread over insert, choose and cancel are the sign it hasn't.",
      "What the machine will accept right now (nothing in, coins in, a card waiting) can be said in one place.",
      "Two screens on one machine: checking the slot, taking the product and taking the money has to be one step.",
    ],
  },
  {
    number: 3,
    id: "library",
    title: "Library",
    difficulty: "Medium",
    statement: `A small town library still lends its books on paper cards, and wants software for the desk. Design it and build it so that a colleague could take it over next month and keep adding to it.

The tests only use the class \`Library\`. Everything behind it is up to you: which classes there are, what they're called and what each one takes care of.

\`join(member, card)\` signs someone up with a "standard" or a "student" card and returns true. It returns false and changes nothing if they're a member already.
\`add(title, copies)\` adds copies of a book and returns how many the library owns now.
\`borrow(member, title, day)\` lends a copy and returns "DUE 15", with the last day it can come back without a fee.
\`giveBack(member, title, day)\` takes the copy back and returns the fee, or -1 if that member doesn't have it.

A standard card can hold 2 books at a time, a student card 4. A loan lasts 14 days, so a book borrowed on day 1 is due on day 15. Each day after that costs 5.

\`borrow\` returns "HAS IT" if the member has a copy of that book already, and otherwise "LIMIT" if their card is full. If no copy is free for them, they join the queue for that book and get "WAITING 1", with their place in it. Asking again doesn't change their place.

When a copy comes in and people are waiting, it's kept for the first of them, who leaves the queue. Nobody else can borrow that copy.`,
    examples: [
      {
        ...library(undefined, ["join", ["ana", "standard"], true], ["join", ["ben", "student"], true], ["add", ["Emma", 1], 1], ["borrow", ["ana", "Emma", 1], "DUE 15"], ["borrow", ["ben", "Emma", 3], "WAITING 1"], ["giveBack", ["ana", "Emma", 17], 10], ["borrow", ["ben", "Emma", 18], "DUE 32"]),
        note: "Two days late costs 10. The copy was kept for ben.",
      },
      {
        ...library(undefined, ["join", ["ana", "standard"], true], ["add", ["Emma", 1], 1], ["add", ["Dune", 1], 1], ["add", ["Momo", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ana", "Dune", 0], "DUE 14"], ["borrow", ["ana", "Momo", 0], "LIMIT"], ["borrow", ["ana", "Emma", 0], "HAS IT"]),
        note: "Two books is all a standard card can hold.",
      },
    ],
    constraints: [
      "Days are whole numbers, and never go backwards",
      "Every member and every book in borrow and giveBack is known to the library",
      "Up to 1,000 members and books, all in memory; the tests make one call at a time",
      "Keep everything in this one file",
    ],
    call: {
      kind: "class",
      name: "Library",
      params: [],
      methods: [
        { name: "join", params: [{ name: "member", type: "String" }, { name: "card", type: "String" }], returns: "boolean" },
        { name: "add", params: [{ name: "title", type: "String" }, { name: "copies", type: "int" }], returns: "int" },
        { name: "borrow", params: [{ name: "member", type: "String" }, { name: "title", type: "String" }, { name: "day", type: "int" }], returns: "String" },
        { name: "giveBack", params: [{ name: "member", type: "String" }, { name: "title", type: "String" }, { name: "day", type: "int" }], returns: "int" },
      ],
    },
    hidden: [
      ...lending,
      library("students have the same days and the same fee", ["join", ["ben", "student"], true], ["add", ["Emma", 1], 1], ["borrow", ["ben", "Emma", 0], "DUE 14"], ["giveBack", ["ben", "Emma", 17], 15]),
      library("a student card holds four", ["join", ["ben", "student"], true], ["add", ["Emma", 1], 1], ["add", ["Dune", 1], 1], ["add", ["Ulysses", 1], 1], ["add", ["Heidi", 1], 1], ["add", ["Momo", 1], 1], ["borrow", ["ben", "Emma", 0], "DUE 14"], ["borrow", ["ben", "Dune", 0], "DUE 14"], ["borrow", ["ben", "Ulysses", 0], "DUE 14"], ["borrow", ["ben", "Heidi", 0], "DUE 14"], ["borrow", ["ben", "Momo", 0], "LIMIT"]),
    ],
    followUp:
      "Okay, let me bring in a change. From next month every kind of card has its own terms, and there's a new card for visitors. The details are on your screen, above the question. Before you touch the code, tell me which parts of your design this affects.",
    change: {
      statement: `From next month each card has its own terms, and there's a new one for visitors. More cards will follow.

"standard": 2 books, 14 days, 5 for each day late.
"student": 4 books, 28 days, 2 for each day late.
"visitor": 1 book, 7 days, 10 for each day late. Visitors can't wait for a book: if no copy is free they get "NONE FREE" and don't join the queue.

Everything else stays as it is, and so do the methods of \`Library\`.`,
      examples: [
        {
          ...library(undefined, ["join", ["ben", "student"], true], ["join", ["vic", "visitor"], true], ["add", ["Emma", 1], 1], ["borrow", ["ben", "Emma", 0], "DUE 28"], ["borrow", ["vic", "Emma", 1], "NONE FREE"], ["giveBack", ["ben", "Emma", 30], 4], ["borrow", ["vic", "Emma", 31], "DUE 38"]),
          note: "Two days late on a student card costs 4.",
        },
      ],
      hidden: [
        ...lending,
        library("a visitor holds one book, for a week, and pays more", ["join", ["vic", "visitor"], true], ["add", ["Emma", 1], 1], ["add", ["Dune", 1], 1], ["borrow", ["vic", "Emma", 5], "DUE 12"], ["borrow", ["vic", "Dune", 5], "LIMIT"], ["giveBack", ["vic", "Emma", 15], 30], ["borrow", ["vic", "Dune", 15], "DUE 22"]),
        library("a student's days and fee", ["join", ["ben", "student"], true], ["add", ["Emma", 1], 1], ["borrow", ["ben", "Emma", 2], "DUE 30"], ["giveBack", ["ben", "Emma", 33], 6]),
        library("a visitor who was turned away isn't in the queue", ["join", ["ana", "standard"], true], ["join", ["ben", "standard"], true], ["join", ["vic", "visitor"], true], ["add", ["Emma", 1], 1], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["vic", "Emma", 1], "NONE FREE"], ["borrow", ["ben", "Emma", 2], "WAITING 1"], ["giveBack", ["ana", "Emma", 3], 0], ["borrow", ["vic", "Emma", 3], "NONE FREE"], ["borrow", ["ben", "Emma", 4], "DUE 18"]),
        library("the terms go with the member, not with the book", ["join", ["ana", "standard"], true], ["join", ["ben", "student"], true], ["add", ["Emma", 2], 2], ["borrow", ["ana", "Emma", 0], "DUE 14"], ["borrow", ["ben", "Emma", 0], "DUE 28"], ["giveBack", ["ben", "Emma", 29], 2], ["giveBack", ["ana", "Emma", 29], 75]),
      ],
    },
    judgeNotes: [
      "What a card allows (how many books, how long, what a late day costs) is one thing with one home, so a new card is an entry and not another if in every method.",
      "Who gets the next copy is decided in one place, for a returned copy and for new ones alike.",
      "The copies of a book, who they're kept for and who's waiting belong together. Otherwise free copies are counted differently in different methods.",
      "A loan (member, book, due day) is a thing of its own, so the fee can be worked out without looking anything up again.",
      "Library coordinates, and holds no terms of a card itself.",
      "In the change, whether someone may wait is a term of the card too, not a check for visitors inside the queue.",
      "Two desks: finding a free copy and lending it has to be one step, or the same copy goes out twice.",
    ],
  },
  {
    number: 4,
    id: "request-quota",
    title: "Request Quota",
    difficulty: "Medium",
    statement: `A weather service lets each customer make only so many calls in a while, so that nobody uses it all up. Design the part that decides which calls go through, and build it so that a colleague could take it over next month and keep adding to it.

The tests only use the class \`Quota\`. Everything behind it is up to you: which classes there are, what they're called and what each one takes care of.

\`Quota(perCustomer, overall, seconds)\` sets how many calls each customer may make in a period, how many all customers together may make in it, and how many seconds a period lasts.
\`setLimit(customer, limit)\` gives one customer a limit of their own instead of \`perCustomer\`.
\`allow(customer, second)\` returns whether this call may go through, and counts it if so.
\`left(customer, second)\` returns how many calls this customer could still make right now.

Periods follow each other from second 0. With periods of 60 seconds, the first is seconds 0 to 59 and the next starts at second 60. Every count starts again at 0 with a new period.

A call goes through only if there's room under the customer's limit and under the overall one. A call that's refused counts for neither. \`left\` is the smaller of what's left under both.`,
    examples: [
      {
        ...quota(undefined, [2, 100, 60], ["allow", ["ana", 0], true], ["allow", ["ana", 30], true], ["allow", ["ana", 59], false], ["allow", ["ana", 60], true]),
        note: "Second 60 is in the next period.",
      },
      {
        ...quota(undefined, [2, 3, 10], ["setLimit", ["ana", 3], null], ["allow", ["ana", 0], true], ["allow", ["ana", 1], true], ["allow", ["ben", 2], true], ["left", ["ana", 3], 0], ["allow", ["ben", 4], false]),
        note: "Both have calls of their own left, but the three for everyone are used up.",
      },
    ],
    constraints: [
      "Limits and seconds are whole numbers, at least 1, and seconds never go backwards",
      "setLimit is called at most once for a customer, before their first call",
      "Up to 10,000 customers, all in memory; the tests make one call at a time",
      "Keep everything in this one file",
    ],
    call: {
      kind: "class",
      name: "Quota",
      params: [{ name: "perCustomer", type: "int" }, { name: "overall", type: "int" }, { name: "seconds", type: "int" }],
      methods: [
        { name: "setLimit", params: [{ name: "customer", type: "String" }, { name: "limit", type: "int" }], returns: "void" },
        { name: "allow", params: [{ name: "customer", type: "String" }, { name: "second", type: "int" }], returns: "boolean" },
        { name: "left", params: [{ name: "customer", type: "String" }, { name: "second", type: "int" }], returns: "int" },
      ],
    },
    hidden: [
      ...countingInPeriods,
      quota("a limit of its own starts again with the period too", [1, 10, 10], ["setLimit", ["big", 3], null], ["allow", ["big", 8], true], ["allow", ["big", 9], true], ["allow", ["big", 9], true], ["allow", ["big", 9], false], ["left", ["big", 10], 3], ["allow", ["big", 11], true]),
    ],
    followUp:
      "Okay, let me bring in a change. Customers with a limit of their own found out that they can make all their calls at the end of one period and again at the start of the next. For them, calls are counted in another way from now on. The details are on your screen, above the question. Before you touch the code, tell me which parts of your design this affects.",
    change: {
      statement: `Customers with a limit of their own make all their calls at the end of one period and again at the start of the next, which is twice what they pay for.

For customers who got a limit from \`setLimit\`, periods no longer matter: each call that went through counts against their limit for \`seconds\` seconds. With 60 seconds, a call at second 50 counts up to and including second 109, and frees its place at second 110.

For everyone else, and for the overall limit, periods work as before. The methods of \`Quota\` stay the same.`,
      examples: [
        {
          ...quota(undefined, [1, 100, 60], ["setLimit", ["ana", 2], null], ["allow", ["ana", 50], true], ["allow", ["ana", 55], true], ["allow", ["ana", 60], false], ["left", ["ana", 109], 0], ["allow", ["ana", 110], true], ["allow", ["ana", 111], false]),
          note: "At second 110 only the call from second 50 has dropped out.",
        },
      ],
      hidden: [
        ...countingInPeriods,
        quota("calls drop out one by one", [1, 50, 10], ["setLimit", ["big", 3], null], ["allow", ["big", 0], true], ["allow", ["big", 4], true], ["allow", ["big", 8], true], ["left", ["big", 9], 0], ["left", ["big", 10], 1], ["left", ["big", 14], 2], ["left", ["big", 17], 2], ["left", ["big", 18], 3]),
        quota("a refused call doesn't count against them later", [1, 50, 10], ["setLimit", ["big", 1], null], ["allow", ["big", 5], true], ["allow", ["big", 9], false], ["allow", ["big", 14], false], ["allow", ["big", 15], true]),
        quota("the overall limit still goes by periods", [1, 2, 10], ["setLimit", ["big", 5], null], ["allow", ["big", 8], true], ["allow", ["big", 9], true], ["allow", ["big", 9], false], ["allow", ["big", 10], true], ["left", ["big", 10], 1]),
        quota("the others still start again with the period", [1, 50, 10], ["setLimit", ["big", 1], null], ["allow", ["big", 9], true], ["allow", ["ana", 9], true], ["allow", ["big", 10], false], ["allow", ["ana", 10], true]),
      ],
    },
    judgeNotes: [
      "How calls are counted is one thing with a small way in (is there room, count one, how many are left), so another way of counting can stand beside it.",
      "The overall limit is the same kind of thing as a customer's limit, and not a second copy of the same code.",
      "Asking whether there's room and using it up are kept apart, because a call may only count when both limits have room.",
      "When a period is over is worked out in one place, and not repeated in allow and left.",
      "In the change, which way of counting a customer gets is decided once, when their count is made, and not again on every call.",
      "They notice what the new way costs: it has to remember each call, not just a number, and old ones have to go.",
      "Two calls at the same moment: seeing that there's room and counting the call has to be one step, over both limits.",
    ],
  },
  {
    number: 5,
    id: "elevators",
    title: "Elevators",
    difficulty: "Hard",
    statement: `An office building needs new software to run its elevators. People choose their floor in the hall, before they get in, and a screen tells them which elevator to take. Design it and build it so that a colleague could take it over next month and keep adding to it.

The tests only use the class \`Elevators\`. Everything behind it is up to you: which classes there are, what they're called and what each one takes care of.

\`Elevators(count, floors)\` says how many elevators and floors there are. Elevators are numbered from 1, floors from 0, and every elevator starts at floor 0.
\`request(from, to)\` gives a ride to one of the elevators and returns its number.
\`step(steps)\` lets that much time pass for all of them and returns how many rides aren't finished yet.
\`floor(elevator)\` returns the floor an elevator is at.

An elevator does its rides one after the other, in the order it got them: it goes to \`from\`, stops, goes to \`to\` and stops. In one step it either moves one floor or makes one stop. The ride is finished with its second stop. Without rides it stays where it is.

A ride goes to the elevator that can reach \`from\` first, after finishing the rides it already has. If several are equally fast, it goes to the one with the lowest number.`,
    examples: [
      {
        ...elevators(undefined, [2, 10], ["request", [3, 5], 1], ["step", [3], 1], ["floor", [1], 3], ["step", [1], 1], ["floor", [1], 3], ["step", [3], 0], ["floor", [1], 5]),
        note: "Three steps up, one to stop, two more up and one to stop.",
      },
      {
        ...elevators(undefined, [2, 10], ["request", [0, 9], 1], ["request", [2, 0], 2], ["request", [1, 4], 2]),
        note: "Elevator 2 has 6 steps left and then goes up one floor. Elevator 1 has 11 steps left and is far away.",
      },
    ],
    constraints: [
      "At least 2 elevators and 2 floors; from and to are never the same floor",
      "Up to 20 elevators, 100 floors and 1,000 rides, all in memory",
      "The tests make one call at a time, and no time passes between calls except in step",
      "Keep everything in this one file",
    ],
    call: {
      kind: "class",
      name: "Elevators",
      params: [{ name: "count", type: "int" }, { name: "floors", type: "int" }],
      methods: [
        { name: "request", params: [{ name: "from", type: "int" }, { name: "to", type: "int" }], returns: "int" },
        { name: "step", params: [{ name: "steps", type: "int" }], returns: "int" },
        { name: "floor", params: [{ name: "elevator", type: "int" }], returns: "int" },
      ],
    },
    hidden: [
      ...ordinaryRides,
      elevators("the one that gets there first", [2, 9], ["request", [0, 6], 1], ["step", [8], 0], ["request", [5, 3], 1], ["request", [1, 0], 2]),
      elevators("the lowest number when it makes no difference", [2, 9], ["request", [4, 0], 1], ["request", [4, 0], 2], ["request", [4, 0], 1]),
      elevators("work that's still to do counts", [2, 9], ["request", [0, 8], 1], ["request", [8, 0], 2], ["step", [10], 1], ["floor", [1], 8], ["request", [7, 0], 1]),
      elevators("rides are finished one after the other", [2, 9], ["request", [2, 4], 1], ["request", [8, 0], 2], ["request", [3, 5], 1], ["step", [6], 2], ["floor", [1], 4], ["step", [2], 2], ["floor", [1], 3], ["step", [3], 1], ["floor", [1], 5], ["floor", [2], 6]),
      elevators("the last one is as good as the others", [2, 30], ["request", [0, 5], 1], ["request", [3, 4], 2], ["step", [4], 2], ["floor", [2], 3], ["step", [2], 1], ["floor", [2], 4]),
      elevators("counting from the middle of a ride", [3, 20], ["request", [0, 10], 1], ["request", [5, 0], 2], ["request", [9, 1], 3], ["step", [6], 3], ["floor", [1], 5], ["floor", [2], 5], ["floor", [3], 6], ["request", [10, 12], 1], ["request", [0, 3], 2]),
    ],
    followUp:
      "Okay, let me bring in a change. The last elevator becomes an express for the upper floors. The details are on your screen, above the question. Before you touch the code, tell me which parts of your design this affects.",
    change: {
      statement: `The elevator with the highest number becomes an express for the upper floors.

It only stops at floor 0 and from floor 10 up, so it never gets a ride that starts or ends on floors 1 to 9. It moves two floors in a step, or one if that's all that's left to its next stop. A stop still takes one step.

A ride still goes to the elevator that can reach \`from\` first, out of those that can do it. The other elevators stay as they are, and so do the methods of \`Elevators\`.`,
      examples: [
        {
          ...elevators(undefined, [2, 30], ["request", [20, 0], 2], ["step", [5], 1], ["floor", [1], 0], ["floor", [2], 10], ["request", [15, 4], 1]),
          note: "The express reaches floor 20 in 10 steps. It can't stop at floor 4.",
        },
      ],
      hidden: [
        ...ordinaryRides,
        elevators("one floor in the last step before a stop", [2, 30], ["request", [13, 0], 2], ["step", [6], 1], ["floor", [2], 12], ["step", [1], 1], ["floor", [2], 13], ["step", [1], 1], ["floor", [2], 13], ["step", [1], 1], ["floor", [2], 11]),
        elevators("floors 1 to 9 are for the others, also when the express is nearer", [2, 30], ["request", [12, 14], 2], ["step", [9], 0], ["floor", [2], 14], ["request", [12, 9], 1], ["request", [9, 12], 1], ["request", [10, 11], 2]),
        elevators("the lowest number when the express is no faster", [2, 30], ["request", [0, 10], 1], ["request", [0, 12], 2], ["step", [8], 1], ["floor", [2], 12], ["floor", [1], 7]),
        elevators("its rides are counted at its own speed", [3, 40], ["request", [30, 28], 3], ["request", [30, 0], 3], ["request", [20, 25], 1], ["step", [18], 2], ["floor", [3], 28], ["floor", [1], 18]),
      ],
    },
    judgeNotes: [
      "How far along an elevator is and how it moves belong to the elevator. Nobody else changes its floor.",
      "Choosing an elevator is a job of its own, and asks each one how soon it could be there instead of working it out from its insides.",
      "Moving and estimating use the same rules. If they're written twice, the change has to be made twice and they drift apart.",
      "A ride with its two stops is a thing of its own, or the stops become one list where nobody knows which ride is finished.",
      "In the change, speed and the floors it stops at belong to the kind of elevator, so choosing one stays almost as it was and moving has no check for the last number.",
      "Time only passes in step, and every elevator gets the same time.",
      "Two people asking at the same moment: picking an elevator and giving it the ride has to be one step, or both count on the same free one.",
    ],
  },
];

/** The same problem once the change has been given: new examples and tests, same front class. */
export function withChange<P extends CodingProblem>(problem: P | undefined): P | undefined {
  return problem?.change ? { ...problem, examples: problem.change.examples, hidden: problem.change.hidden } : problem;
}
