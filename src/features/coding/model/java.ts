// What the app needs to know about a language: the starter code, and which
// types tests can use. Running it is the bridge's job (server/code-runner.mjs).

import type { CodeCall, CodingProblem, Param } from "../../../entities/coding";

const SIMPLE = "(?:int|long|double|boolean|char|String|ListNode|TreeNode)";
const BOXED = "(?:Integer|Long|Double|Boolean|Character|String)";
const TYPE = new RegExp(`^(?:${SIMPLE}(?:\\[\\]){0,2}|List<${BOXED}>|List<List<${BOXED}>>)$`);

/** Types a test can pass in and compare. */
export function isTestType(type: string): boolean {
  return TYPE.test(type);
}

const list = (params: Param[]) => params.map((p) => `${p.type} ${p.name}`).join(", ");

function emptyReturn(type: string): string {
  if (type === "void") return "";
  if (["int", "long", "double"].includes(type)) return "return 0;";
  if (type === "boolean") return "return false;";
  if (type === "char") return "return ' ';";
  return "return null;";
}

function method(name: string, params: Param[], returns: string): string {
  const body = ["// Your code here", emptyReturn(returns)].filter(Boolean).map((l) => `        ${l}`);
  return `    public ${returns} ${name}(${list(params)}) {\n${body.join("\n")}\n    }`;
}

const NODES: Record<string, string> = {
  ListNode: `// Already defined for you:
// class ListNode { int val; ListNode next; ListNode(int val) {...} ListNode(int val, ListNode next) {...} }`,
  TreeNode: `// Already defined for you:
// class TreeNode { int val; TreeNode left, right; TreeNode(int val) {...} }`,
};

function starterFor(call: CodeCall): string {
  if (call.kind === "method") return `class Solution {\n${method(call.name, call.params, call.returns)}\n}\n`;
  const constructor = `    public ${call.name}(${list(call.params)}) {\n        // Your code here\n    }`;
  const methods = call.methods.map((m) => method(m.name, m.params, m.returns));
  return `class ${call.name} {\n${[constructor, ...methods].join("\n\n")}\n}\n`;
}

/** The code a new session starts with. */
export function starterCode({ call, change }: Pick<CodingProblem, "call" | "change">): string {
  if (!call) {
    return `import java.util.*;

class Solution {
    // Your code here

    public static void main(String[] args) {
        // Call it here and print what comes back.
    }
}
`;
  }
  if (change) {
    return `import java.util.*;

// The tests only use this class. Put your own classes, interfaces and enums
// around it, and add a main method anywhere if you want to try things out.
${starterFor(call)}`;
  }
  const types = JSON.stringify(call);
  const notes = Object.keys(NODES).filter((n) => types.includes(n)).map((n) => `${NODES[n]}\n\n`);
  return `import java.util.*;\n\n${notes.join("")}${starterFor(call)}`;
}

/** Names a parsed question may use for its method. */
export const isJavaName = (name: string) => /^[a-zA-Z_]\w{0,40}$/.test(name);
