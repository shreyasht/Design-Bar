// Opens every link on the judge's reading list and says which ones are gone.
// Run it with `npm run check:links`; GitHub runs it when the list changes.
import { readFileSync } from "node:fs";

const lists = ["reading-list.json", "agent-reading-list.json", "coding-reading-list.json", "low-level-reading-list.json", "leadership-reading-list.json"].map((file) =>
  JSON.parse(readFileSync(new URL(`../src/features/judge/model/${file}`, import.meta.url), "utf8")),
);
const urls = [...new Set(lists.flatMap((list) => Object.values(list)).flatMap((topic) => topic.links.map((l) => l.url)))];

async function check(url) {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; link-check)", Accept: "text/html,*/*" },
      signal: AbortSignal.timeout(30_000),
    });
    await response.body?.cancel();
    if (response.status === 404 || response.status === 410) return { url, gone: true, note: `gone (${response.status})` };
    // Some sites turn programs away (403, 429). That says nothing about the page.
    if (!response.ok) return { url, note: `couldn't check (${response.status})` };
    return { url, ok: true, note: response.url === url ? "" : `moved to ${response.url}` };
  } catch (err) {
    return { url, note: `couldn't check (${err.cause?.code ?? err.name})` };
  }
}

const results = await Promise.all(urls.map(check));
for (const { url, note } of results) if (note) console.log(`${note}: ${url}`);
const count = (test) => results.filter(test).length;
console.log(`${urls.length} links: ${count((r) => r.ok)} open, ${count((r) => r.gone)} gone, ${count((r) => !r.ok && !r.gone)} couldn't be checked.`);
process.exit(count((r) => r.gone) ? 1 : 0);
