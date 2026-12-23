// What the feedback can link to. The judge only picks topic names from this list;
// it never writes an address itself, so a report can't hold a made-up link.
// To add one, see "Adding to the reading list" in CONTRIBUTING.md.

import type { ReadingLink } from "../../../entities/recording";
import agentList from "./agent-reading-list.json";
import codingList from "./coding-reading-list.json";
import list from "./reading-list.json";

type Topic = { about: string; links: ReadingLink[] };

export const READING_LIST: Record<string, Topic> = list;
/** On top of READING_LIST, for problems about building AI agents. */
export const AGENT_READING_LIST: Record<string, Topic> = agentList;
export const CODING_READING_LIST: Record<string, Topic> = codingList;

/** Links for the topics the judge named, without repeats. Unknown topics are ignored. */
export function linksFor(topics: string[]): ReadingLink[] {
  const links = topics.flatMap((t) => (READING_LIST[t] ?? AGENT_READING_LIST[t] ?? CODING_READING_LIST[t])?.links ?? []);
  return links.filter((l, i) => links.findIndex((o) => o.url === l.url) === i);
}
