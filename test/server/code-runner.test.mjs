// The code runner's limits, with real Java. On a Mac these also check the sandbox.
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { LIMITS, findJava, hasSandbox, runCode, runInfo } from "../../server/code-runner.mjs";

const hasJava = runInfo().languages.java.ok;
const main = (body, imports = "") => ({
  language: "java",
  code: `${imports}\nclass Solution { public static void main(String[] args) throws Exception { ${body} } }`,
});
const method = (body, tests = [[1]]) => ({
  language: "java",
  code: `class Solution {\n  int f(int a) {\n    ${body}\n  }\n}`,
  call: { method: "f" },
  tests,
});
// A place of its own, so other test files' runs don't show up in it.
const temp = mkdtempSync(path.join(os.tmpdir(), "solve-out-loud-test-"));
process.env.TMPDIR = process.env.TEMP = process.env.TMP = temp;
const leftovers = () => readdirSync(temp);
afterAll(() => rmSync(temp, { recursive: true, force: true }));

describe("what it refuses", () => {
  it.each([
    ["an unknown language", { language: "bash", code: "ls" }],
    ["a language named like a built-in", { language: "constructor", code: "x" }],
    ["no code", { language: "java", code: " " }],
    ["endless code", { language: "java", code: "x".repeat(LIMITS.codeChars + 1) }],
    ["a method name that isn't one", { language: "java", code: "x", call: { method: "f(); g" }, tests: [[1]] }],
    ["no tests", { language: "java", code: "x", call: { method: "f" }, tests: [] }],
  ])("%s", async (_name, request) => {
    await expect(runCode(request)).rejects.toMatchObject({ status: 400 });
  });

  it("says in plain words that Java is missing", () => {
    const missing = findJava({ PATH: "/nowhere" });
    // Macs and sdkman keep Java outside the PATH, so it can still be found there.
    if (!missing.ok) expect(missing.detail).toMatch(/^Java isn't installed, so your code can't be run\. Install it/);
  });
});

describe.runIf(hasJava)("running Java", () => {
  it("returns results, printed text and time for each test", async () => {
    const r = await runCode(method('System.out.println("a is " + a); return a * 2;', [[2], [5]]));
    expect(r.status).toBe("ok");
    expect(r.tests.map((t) => t.output)).toEqual([4, 10]);
    expect(r.tests[1].printed).toBe(`a is 5${os.EOL}`);
  });

  it("shows compiler messages with the line, without the temporary folder", async () => {
    const r = await runCode(method("return a"));
    expect(r.status).toBe("compile-error");
    expect(r.printed).toMatch(/^Solution\.java:3: error: ';' expected/);
    expect(r.printed).not.toContain(os.tmpdir());
  });

  it("says where the code failed, and goes on with the next test", async () => {
    const r = await runCode(method("int[] x = new int[1];\n    return x[a];", [[4], [0]]));
    expect(r.tests[0]).toMatchObject({ status: "error", error: "ArrayIndexOutOfBoundsException: Index 4 out of bounds for length 1 (line 4)" });
    expect(r.tests[1]).toMatchObject({ status: "ok", output: 0 });
  });

  it("stops a test that never ends, and doesn't run the rest", async () => {
    const r = await runCode(method("while (a > 1) {}\n    return a;", [[1], [2], [1]]));
    expect(r.tests.map((t) => t.status)).toEqual(["ok", "timeout", "not-run"]);
  });

  it("limits memory", async () => {
    const r = await runCode(method("return new long[200][1 << 20].length;"));
    expect(r.tests[0]).toMatchObject({ status: "error" });
    expect(r.tests[0].error).toMatch(/^OutOfMemoryError/);
  });

  it("limits what's printed", async () => {
    const r = await runCode(main('while (true) System.out.println("spam spam spam");'));
    expect(r.status).toBe("output-limit");
    expect(r.printed.length).toBeLessThan(10_000);
  });

  it("notices code that ends the program itself", async () => {
    const r = await runCode(method("System.exit(0);\n    return 1;"));
    expect(r.status).toBe("crashed");
    expect(r.tests).toEqual([{ status: "not-run" }]);
  });

  it("builds a class and makes the calls on it", async () => {
    const r = await runCode({
      language: "java",
      code: "class Counter { int n; Counter(int n) { this.n = n; } void add(int k) { n += k; } int get() { return n; } }",
      call: { className: "Counter" },
      tests: [{ ops: ["Counter", "add", "get"], args: [[3], [4], []] }],
    });
    expect(r.tests[0].output).toEqual([null, null, 7]);
  });

  it("takes a design with many public classes in one file, and keeps the line numbers", async () => {
    const lot = (body) => ({
      language: "java",
      code: `public interface Pricing {\n  int fee(int hours);\n  default int twice(int hours) { return 2 * fee(hours); }\n}\npublic class Flat implements Pricing {\n  public int fee(int hours) { ${body} }\n}\npublic class Lot extends Flat { }\n`,
      call: { className: "Lot" },
      tests: [{ ops: ["Lot", "fee", "twice"], args: [[], [3], [3]] }],
    });
    // The front class may get its methods from a parent class or an interface.
    expect((await runCode(lot("return hours * 20;"))).tests[0].output).toEqual([null, 60, 120]);
    expect((await runCode(lot("return hours"))).printed).toMatch(/:6: error: ';' expected/);
  });

  it("passes in lists, trees and text, and reads them back", async () => {
    const r = await runCode({
      language: "java",
      code: `import java.util.*; class Solution { List<List<String>> f(ListNode a, TreeNode b, char[][] c, String d, double e) {
        return List.of(List.of("" + a.next.val, "" + b.right.val), List.of("" + c[1][0], d, "" + e)); } }`,
      call: { method: "f" },
      tests: [[[1, 2], [5, null, 7], [["x"], ["y"]], 'é"\n', 1.5]],
    });
    expect(r.tests[0].output).toEqual([["2", "7"], ["y", 'é"\n', "1.5"]]);
  });

  it("runs a plain main method when there are no tests, whatever the class is called", async () => {
    const r = await runCode({ language: "java", code: 'public class Main { public static void main(String[] a) { System.out.println("hi"); } }' });
    expect(r).toMatchObject({ status: "ok", printed: "hi" });
    expect((await runCode({ language: "java", code: "class Solution {}" })).printed).toMatch(/Add a main method/);
  });

  it("gives the code none of your environment", async () => {
    process.env.SOLVE_OUT_LOUD_TEST_SECRET = "s3cret";
    const r = await runCode(main("System.out.println(System.getenv()); System.out.println(System.getProperty(\"user.home\"));"));
    delete process.env.SOLVE_OUT_LOUD_TEST_SECRET;
    expect(r.printed).not.toContain("s3cret");
    expect(r.printed).not.toMatch(/HOME=(?!\S*solve-out-loud-run-)/);
    expect(r.printed.split("\n").at(-1)).toContain("solve-out-loud-run-");
  });

  it("stops at once when it's called off, and takes one run at a time", async () => {
    const stop = new AbortController();
    const started = Date.now();
    const first = runCode(main("while (true) {}"), { signal: stop.signal });
    await expect(runCode(main(""))).rejects.toMatchObject({ status: 409 });
    setTimeout(() => stop.abort(), 1500);
    expect((await first).status).toBe("stopped");
    expect(Date.now() - started).toBeLessThan(6000);
    expect((await runCode(main('System.out.print("again");'))).printed).toBe("again");
  });

  it("leaves nothing behind", async () => {
    await runCode(main('new java.io.File("left.txt").createNewFile();'));
    expect(leftovers()).toEqual([]);
  });

  it.runIf(process.platform === "linux")("stops programs the code started, even ones that broke away", async () => {
    const { readFileSync } = await import("node:fs");
    const alive = () =>
      readdirSync("/proc").filter((p) => {
        try {
          return /^\d+$/.test(p) && /sleep\0(7711|7712)/.test(readFileSync(`/proc/${p}/cmdline`, "utf8"));
        } catch {
          return false;
        }
      });
    const r = await runCode(main('new ProcessBuilder("setsid", "sleep", "7711").start(); new ProcessBuilder("sleep", "7712").start(); Thread.sleep(300); System.out.print("done");'));
    expect(r.printed).toBe("done");
    expect(alive()).toEqual([]);
  });
});

describe.runIf(hasJava && hasSandbox())("the macOS sandbox", () => {
  const io = "import java.net.*; import java.nio.file.*;";
  const attempt = (action) => main(`try { ${action} System.out.print("got out"); } catch (Throwable t) { System.out.print("held: " + t); }`, io);

  it("runs normal code, which can use its own folder", async () => {
    const r = await runCode(attempt('Files.writeString(Path.of("a.txt"), "x"); Files.readString(Path.of("a.txt"));'));
    expect(r.printed).toBe("got out");
  });

  it("keeps the code off the network, even this computer's", async () => {
    const server = http.createServer((_req, res) => res.end("hi"));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const r = await runCode(attempt(`new Socket("127.0.0.1", ${port}).close();`));
    server.close();
    expect(r.printed).toMatch(/^held: /);
  });

  it("keeps your home folder unread and unwritten", async () => {
    const dir = mkdtempSync(path.join(os.homedir(), "solve-out-loud-sandbox-test-"));
    writeFileSync(path.join(dir, "secret.txt"), "s3cret");
    try {
      const read = await runCode(attempt(`System.out.print(Files.readString(Path.of("${dir}/secret.txt")));`));
      expect(read.printed).toMatch(/^held: /);
      const write = await runCode(attempt(`Files.writeString(Path.of("${dir}/new.txt"), "x");`));
      expect(write.printed).toMatch(/^held: /);
      expect(existsSync(path.join(dir, "new.txt"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("can't start other programs", async () => {
    const r = await runCode(attempt('new ProcessBuilder("/bin/echo", "hi").start().waitFor();'));
    expect(r.printed).toMatch(/^held: /);
  });
});
