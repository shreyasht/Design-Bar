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
];

/** The same problem once the change has been given: new examples and tests, same front class. */
export function withChange<P extends CodingProblem>(problem: P | undefined): P | undefined {
  return problem?.change ? { ...problem, examples: problem.change.examples, hidden: problem.change.hidden } : problem;
}
