/** The ones with every word of the search in their text. A number on its own finds the one that has it. */
export function findNumbered<T extends { number: number }>(all: T[], search: string, textOf: (item: T) => string): T[] {
  const words = search.toLowerCase().replace(/#/g, " ").split(/\s+/).filter(Boolean);
  const numbered = all.filter((item) => words.length === 1 && String(item.number) === words[0]);
  if (numbered.length) return numbered;
  return all.filter((item) => {
    const text = textOf(item).toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
