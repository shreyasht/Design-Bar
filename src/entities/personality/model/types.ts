/** How Hobbs comes across in one interview. It changes his manner, never what he asks for or how you're scored. */
export type Personality = "warm" | "rushed" | "skeptical" | "quiet";

/** What you choose before an interview. A surprise is settled when the interview starts. */
export type PersonalityPick = Personality | "surprise";

export const personalityLabels: Record<Personality, string> = {
  warm: "Warm",
  rushed: "Rushed",
  skeptical: "Skeptical",
  quiet: "Quiet",
};

/** Who interviews you. Nobody was picked for interviews from before there was a choice: that's Hobbs as he always was. */
export function whoYouGet(pick: PersonalityPick | undefined, random = Math.random()): Personality | undefined {
  if (pick !== "surprise") return pick;
  const all = Object.keys(personalityLabels) as Personality[];
  return all[Math.floor(random * all.length)];
}
