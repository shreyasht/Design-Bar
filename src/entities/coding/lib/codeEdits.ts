// Putting the AI partner's code into the editor. An edit names the lines it goes with, and it's only
// made when those lines are there exactly once. So if the candidate changed them in the meantime,
// nothing is written and nothing they typed is lost.

/** New code in place of `find`, below `after`, or at the end when it has neither. */
export type CodeEdit = { find?: string; after?: string; put: string };
/** One place that was changed: what stood there, and what stands there now. */
export type WrittenPiece = { was: string; now: string };
export type CodeChange = { from: number; to: number; insert: string };

const trimEnds = (lines: string[]) => {
  const first = lines.findIndex((l) => l.trim());
  return first < 0 ? [] : lines.slice(first, lines.length - [...lines].reverse().findIndex((l) => l.trim()));
};
const indentOf = (line: string) => line.match(/^[ \t]*/)![0].length;

/** The one place these lines stand in the code, whatever their indentation. */
function locate(code: string, wanted: string): { from: number; to: number; indent: number; wantedIndent: number } | undefined {
  const lines = code.split("\n");
  const find = trimEnds(wanted.split("\n"));
  if (!find.length) return undefined;
  const same = (at: number) => find.every((l, i) => lines[at + i]?.trim() === l.trim());
  const places = lines.map((_, i) => i).filter(same);
  if (places.length !== 1) return undefined;
  const before = lines.slice(0, places[0]);
  const from = before.reduce((n, l) => n + l.length + 1, 0);
  return { from, to: from + lines.slice(places[0], places[0] + find.length).join("\n").length, indent: indentOf(lines[places[0]]), wantedIndent: indentOf(find[0]) };
}

/** Moves the new lines over by as much as the model had the old ones off. */
function shift(text: string, by: number): string {
  if (!by) return text;
  return text
    .split("\n")
    .map((l) => (!l.trim() ? l : by > 0 ? " ".repeat(by) + l : l.slice(Math.min(-by, indentOf(l)))))
    .join("\n");
}

/** Where every edit goes, or undefined when one of them has no clear place. It's all of them or none. */
export function placeEdits(code: string, edits: CodeEdit[]): { changes: CodeChange[]; pieces: WrittenPiece[] } | undefined {
  const changes: CodeChange[] = [];
  for (const { find, after, put } of edits) {
    const text = trimEnds(put.split("\n")).join("\n");
    const anchor = find ?? after;
    if (anchor === undefined) {
      if (!text) return undefined;
      const end = code.trimEnd().length;
      changes.push({ from: end, to: end, insert: `${end ? "\n\n" : ""}${text}` });
      continue;
    }
    const place = locate(code, anchor);
    if (!place) return undefined;
    const insert = shift(text, place.indent - place.wantedIndent);
    if (find === undefined) changes.push({ from: place.to, to: place.to, insert: `\n${insert}` });
    // Taking lines out takes their line break along, and keeps a neighbour in view for undoing it.
    else if (!insert) {
      const start = place.from ? code.lastIndexOf("\n", place.from - 2) + 1 : 0;
      changes.push({ from: start, to: place.to, insert: code.slice(start, Math.max(start, place.from - 1)) });
    } else changes.push({ from: place.from, to: place.to, insert });
  }
  changes.sort((a, b) => a.from - b.from || a.to - b.to);
  if (changes.some((c, i) => i > 0 && c.from < changes[i - 1].to)) return undefined;
  if (changes.every((c) => code.slice(c.from, c.to) === c.insert)) return undefined;
  return { changes, pieces: changes.map((c) => ({ was: code.slice(c.from, c.to), now: c.insert })) };
}

/** Takes back what was written, or undefined when those lines have been changed since. The rest of the code stays as it is. */
export function takeBack(code: string, pieces: WrittenPiece[]): CodeChange[] | undefined {
  const changes: CodeChange[] = [];
  for (const { was, now } of pieces) {
    const from = now ? code.indexOf(now) : -1;
    if (from < 0 || code.indexOf(now, from + 1) >= 0) return undefined;
    changes.push({ from, to: from + now.length, insert: was });
  }
  changes.sort((a, b) => a.from - b.from);
  return changes.some((c, i) => i > 0 && c.from < changes[i - 1].to) ? undefined : changes;
}
