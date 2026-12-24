import { describe, expect, it } from "vitest";
import { forSpawn } from "../../server/windows.mjs";

describe("starting programs", () => {
  it("quotes what Windows' shell would split up or read as its own syntax", () => {
    expect(forSpawn("py", ["-3.12", "-c", "import sys; print(sys.version)", ""], true)).toEqual({
      cmd: "py",
      args: ["-3.12", "-c", '"import sys; print(sys.version)"', '""'],
      shell: true,
    });
    expect(forSpawn("C:\\Users\\Zoë B\\python.exe", ["C:\\R&D\\tts.py", "--check"], true)).toMatchObject({
      cmd: '"C:\\Users\\Zoë B\\python.exe"',
      args: ['"C:\\R&D\\tts.py"', "--check"],
    });
  });

  it("uses no shell and changes nothing elsewhere", () => {
    expect(forSpawn("my tool", ["a b", ""], false)).toEqual({ cmd: "my tool", args: ["a b", ""], shell: false });
  });
});
