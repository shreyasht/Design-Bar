// Turns a question you paste into something with starter code and tests. The AI
// only describes the method and writes example values; it never writes code that
// gets run. Whatever can't be used safely is dropped, down to a plain editor.

import { chatCompletion } from "../../../shared/lib/ai/chatCompletion";
import type { CodingProblem, CodingTest, Param } from "../../../entities/coding";
import { isJavaName, isTestType } from "../model/java";

const MAX_HIDDEN = 12;

const PROMPT = `You prepare a coding interview question for an app that runs Java code against tests. You get the question as the candidate pasted it. Describe how to call a solution and write tests. Don't solve the question, and don't give hints about how to solve it.

Reply with only this JSON:
{
  "title": string,
  "method": string,
  "params": [{ "name": string, "type": string }],
  "returns": string,
  "anyOrder": boolean,
  "examples": [{ "args": [value for each parameter], "expected": value }],
  "hidden": [{ "name": string, "args": [...], "expected": value }],
  "followUp": string
}

- "title": two to five plain words.
- "method", "params": a Java method name and its parameters, as the question gives them if it does.
- Types must be one of: int, long, double, boolean, char, String, ListNode, TreeNode, arrays of those with one or two dimensions (int[], String[][]), List<Integer>, List<String>, List<List<Integer>>, List<List<String>>. "returns" may also be void when the method changes its first argument in place; then "expected" is that argument afterwards.
- Values are plain JSON. A ListNode is a list of its values, a TreeNode a list of values level by level with null for a missing child.
- "examples": the question's own examples, unchanged. If it has none, write two small ones.
- "hidden": six to ten short tests for the usual and the unusual cases the question allows. "name" says what's special about the input in a few words. Work out each "expected" step by step and leave out any you aren't sure of. Keep every list under 20 values.
- "anyOrder": true only if the question accepts the returned list in any order.
- "followUp": one short spoken question an interviewer could ask once the solution works, such as a changed constraint. No hints.
- If the question can't be tested by calling one method like that (it asks for a class, input from a file, or has many right answers), leave out everything but "title" and "followUp".`;

function parse(reply: string): Record<string, unknown> {
  return JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)) as Record<string, unknown>;
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const items = (value: unknown) => (Array.isArray(value) ? value : []).filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === "object");

function toTests(value: unknown, count: number): CodingTest[] {
  return items(value).flatMap((t) =>
    Array.isArray(t.args) && t.args.length === count && t.expected !== undefined
      ? [{ ...(text(t.name) && { name: text(t.name).slice(0, 80) }), args: t.args as unknown[], expected: t.expected }]
      : [],
  );
}

/** The AI's description as a problem, keeping only what holds together. The statement is your own paste, unchanged. */
export function readPastedSetup(statement: string, raw: Record<string, unknown>): CodingProblem {
  const title = text(raw.title).slice(0, 60) || statement.trim().split("\n")[0].slice(0, 60);
  const base: CodingProblem = {
    title,
    statement: statement.trim(),
    examples: [],
    constraints: [],
    hidden: [],
    ...(text(raw.followUp) && { followUp: text(raw.followUp).slice(0, 400) }),
  };
  const params: Param[] = items(raw.params).map((p) => ({ name: text(p.name), type: text(p.type) }));
  const returns = text(raw.returns);
  const usable =
    isJavaName(text(raw.method)) &&
    params.length > 0 &&
    params.length <= 6 &&
    params.every((p) => isJavaName(p.name) && isTestType(p.type)) &&
    (isTestType(returns) || returns === "void");
  if (!usable) return base;
  const examples = toTests(raw.examples, params.length).slice(0, 4).map(({ args, expected }) => ({ args, expected }));
  if (examples.length === 0) return base;
  return {
    ...base,
    call: { kind: "method", name: text(raw.method), params, returns },
    ...(raw.anyOrder === true && { order: "any" as const }),
    examples,
    hidden: toTests(raw.hidden, params.length)
      .slice(0, MAX_HIDDEN)
      .map((t, i) => ({ ...t, name: t.name ?? `case ${i + 1}` })),
  };
}

export async function setUpPasted(apiKey: string, model: string, statement: string): Promise<CodingProblem> {
  const reply = await chatCompletion(
    apiKey,
    model,
    [
      { role: "system", content: PROMPT },
      { role: "user", content: `The question:\n\n${statement.trim()}` },
    ],
    { temperature: 0.2 },
  );
  try {
    return readPastedSetup(statement, parse(reply));
  } catch {
    // Not usable JSON: the question still works, without tests.
    return readPastedSetup(statement, {});
  }
}
