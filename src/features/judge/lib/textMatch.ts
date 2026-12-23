// Finding one piece of text inside another, forgiving small differences in
// punctuation, case and filler words. Used to check the judge's quotes.

type Token = { word: string; start: number; end: number };

// An arrow counts as a word, so "API -> Redis" isn't proven by two boxes with those names.
function tokens(text: string): Token[] {
  return [...text.matchAll(/->|→|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)].map((m) => ({
    word: m[0].toLowerCase().replace(/['’]/g, "").replace("→", "->"),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** Lower-case words, numbers and arrows, with everything else dropped. */
export function words(text: string): string[] {
  return tokens(text).map((t) => t.word);
}

/** For each length of `b`, how many words of `a` it holds in the same order (gaps allowed). */
function sharedByLength(a: string[], b: string[]): number[] {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const word of a) {
    const next = [0];
    for (let j = 1; j <= b.length; j++) next[j] = word === b[j - 1] ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]);
    row = next;
  }
  return row;
}

/** How many words of `a` appear in `b` in the same order. */
export function sharedInOrder(a: string[], b: string[]): number {
  return sharedByLength(a, b)[b.length];
}

/**
 * The stretch of `text` that best matches `quote`: how much of the quote it holds, in order
 * (0 to 1), and that stretch exactly as it stands in `text`.
 */
export function bestMatch(quote: string, text: string): { score: number; excerpt: string } {
  const needle = words(quote);
  const hay = tokens(text);
  const span = Math.ceil(needle.length * 1.3) + 1;
  let best = { score: 0, from: 0, to: 0 };
  for (let from = 0; from < hay.length; from++) {
    // A real match starts on one of the quote's first words.
    if (!needle.slice(0, 3).includes(hay[from].word)) continue;
    const shared = sharedByLength(needle, hay.slice(from, from + span).map((t) => t.word));
    const most = shared[shared.length - 1];
    const score = most / needle.length;
    const to = from + shared.indexOf(most) - 1;
    // Of two equally good matches, the tighter one is the quote.
    if (score > best.score || (score > 0 && score === best.score && to - from < best.to - best.from)) best = { score, from, to };
  }
  if (!best.score) return { score: 0, excerpt: "" };
  const { end } = hay[best.to];
  return { score: best.score, excerpt: text.slice(hay[best.from].start, /[?!]/.test(text[end] ?? "") ? end + 1 : end) };
}
