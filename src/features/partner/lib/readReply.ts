// The partner's reply as data. Besides plain words and ``` fences for examples, it can hold
// <guided_by>, <open> and <edit> parts; api/askPartner.ts tells it how to use them.

import type { CodeEdit } from "../../../entities/coding";

export type PartnerReply = {
  /** The words, and any example code. */
  text: string;
  /** The candidate's own words the code follows, as the model copied them. */
  guidedBy: string;
  /** What it still needs to know, or empty when nothing is left open. */
  open: string;
  edits: CodeEdit[];
};

const inside = (text: string, tag: string) => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1];
/** Models like to put fences inside the tags. */
const bare = (code: string) => code.replace(/^\s*```.*\n/, "").replace(/\n?[ \t]*```\s*$/, "");

export function readReply(raw: string): PartnerReply {
  const edits = [...raw.matchAll(/<edit>([\s\S]*?)<\/edit>/g)].flatMap(([, body]): CodeEdit[] => {
    const [find, after, put] = ["find", "after", "put"].map((tag) => inside(body, tag));
    if (put === undefined) return [];
    return [{ ...(find?.trim() && { find: bare(find) }), ...(!find?.trim() && after?.trim() && { after: bare(after) }), put: bare(put) }];
  });
  const open = (inside(raw, "open") ?? "").trim();
  return {
    text: raw
      .replace(/<(edit|guided_by|open)>[\s\S]*?<\/\1>/g, "")
      // A reply that was cut off in the middle of an edit.
      .replace(/<(?:edit|guided_by|open)>[\s\S]*$/, "")
      .replace(/^[ \t]*```\w*[ \t]*\n\s*```[ \t]*$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    guidedBy: (inside(raw, "guided_by") ?? "").trim(),
    open: /^\W*(?:nothing|none|no|n\/a|nope)?\W*$/i.test(open) ? "" : open,
    edits,
  };
}
