// Agent problems ("Design an AI agent that...") get extra attention from Jarvis and
// the judge. The question's own words decide, so it works the same for a built-in
// question, a generated one and a recording made earlier.

const AGENT_QUESTION =
  /\b(?:AI|LLM)[- ](?:(?!(?:for|to|that|and|with|by|of|from|between|helps?|human)\b)\w+[- ]){0,3}agents?\b|\bagentic\b|\bmulti-?agent\b|\bautonomous agents?\b/i;

/** True when the question asks for an AI agent. "Support agents" who are people don't count. */
export function isAgentQuestion(question: string | undefined): boolean {
  return AGENT_QUESTION.test(question ?? "");
}
