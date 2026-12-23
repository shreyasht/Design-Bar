// Reads an Excalidraw scene as a graph: named boxes, which arrow goes from where
// to where, and the notes around them. The judge and the interviewer both get
// this as text, because "API -> Database" says more than a list of shapes.

import type { ExcalidrawElementData } from "../../types";

export type SceneNode = {
  /** The Excalidraw element (or group) this box came from. */
  id: string;
  label: string;
  kind: string;
  /** Label of the smallest bigger box drawn around this one, e.g. "VPC". */
  inside?: string;
};

export type SceneEdge = {
  id: string;
  /** Node ids; missing when that end touches nothing. */
  from?: string;
  to?: string;
  label: string;
  arrow: "->" | "<->" | "--";
  /** An end wasn't attached in Excalidraw, so the nearest box was used. */
  guessed: boolean;
};

export type SceneNote = { id: string; text: string; inside?: string };

export type SceneGraph = {
  nodes: SceneNode[];
  edges: SceneEdge[];
  notes: SceneNote[];
  /** Freehand marks and loose lines, which only a picture can show. */
  strokes: number;
};

type Rect = { x: number; y: number; w: number; h: number };
type Box = Rect & { id: string; kind: string; label: string; members: Set<string>; holdsBoxes: boolean };

const SHAPES = new Set(["rectangle", "ellipse", "diamond", "frame", "magicframe", "image", "embeddable", "iframe"]);
/** How close (in canvas pixels) a loose arrow end must be to a box to count as touching it. */
const TOUCH_PX = 40;
/** How far under or over an icon its caption can sit. */
const CAPTION_PX = 30;

const clean = (text: unknown) => String(text ?? "").replace(/\s+/g, " ").trim();
const area = (r: Rect) => r.w * r.h;

function rectOf(el: ExcalidrawElementData): Rect {
  const w = el.width ?? 0;
  const h = el.height ?? 0;
  // Shapes dragged up or left can be stored with a negative size.
  return { x: Math.min(el.x, el.x + w), y: Math.min(el.y, el.y + h), w: Math.abs(w), h: Math.abs(h) };
}

function contains(outer: Rect, inner: Rect, slack = 5): boolean {
  return (
    inner.x >= outer.x - slack &&
    inner.y >= outer.y - slack &&
    inner.x + inner.w <= outer.x + outer.w + slack &&
    inner.y + inner.h <= outer.y + outer.h + slack
  );
}

function hasCentreOf(outer: Rect, inner: Rect): boolean {
  const cx = inner.x + inner.w / 2;
  const cy = inner.y + inner.h / 2;
  return cx >= outer.x && cx <= outer.x + outer.w && cy >= outer.y && cy <= outer.y + outer.h;
}

function distance([px, py]: [number, number], r: Rect): number {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
  return Math.hypot(dx, dy);
}

function smallest<T extends Rect>(boxes: T[]): T | undefined {
  return boxes.reduce<T | undefined>((best, b) => (!best || area(b) < area(best) ? b : best), undefined);
}

/** Boxes from grouped elements: a library icon is many small shapes with at most one text. */
function groupBoxes(elements: ExcalidrawElementData[]): Box[] {
  const groups = new Map<string, ExcalidrawElementData[]>();
  for (const el of elements) {
    const outermost = el.groupIds?.[el.groupIds.length - 1];
    if (outermost) groups.set(outermost, [...(groups.get(outermost) ?? []), el]);
  }
  const boxes: Box[] = [];
  for (const [id, members] of groups) {
    const texts = members.filter((m) => m.type === "text" && clean(m.text));
    if (texts.length > 1 || members.some((m) => m.type === "arrow")) continue;
    const rects = members.map(rectOf);
    const x = Math.min(...rects.map((r) => r.x));
    const y = Math.min(...rects.map((r) => r.y));
    boxes.push({
      id,
      kind: "icon",
      label: clean(texts[0]?.text),
      members: new Set(members.map((m) => m.id)),
      holdsBoxes: false,
      x,
      y,
      w: Math.max(...rects.map((r) => r.x + r.w)) - x,
      h: Math.max(...rects.map((r) => r.y + r.h)) - y,
    });
  }
  return boxes;
}

/** Work out the boxes, connections and notes in a scene. `question` is left out if it's written on the canvas. */
export function buildSceneGraph(
  elements: readonly ExcalidrawElementData[],
  options: { question?: string } = {},
): SceneGraph {
  const live = elements.filter((el) => el && !el.isDeleted);
  const byId = new Map(live.map((el) => [el.id, el]));
  const question = clean(options.question);

  const boundText = new Map<string, string>();
  const freeTexts: ExcalidrawElementData[] = [];
  for (const el of live) {
    if (el.type !== "text" || !clean(el.text)) continue;
    if (el.containerId && byId.has(el.containerId)) boundText.set(el.containerId, clean(el.text));
    else if (!question || clean(el.text) !== question) freeTexts.push(el);
  }

  const boxes = groupBoxes(live);
  const grouped = new Set(boxes.flatMap((b) => [...b.members]));
  for (const el of live) {
    if (!SHAPES.has(el.type) || grouped.has(el.id)) continue;
    const kind = el.type === "magicframe" ? "frame" : el.type;
    const label = boundText.get(el.id) ?? clean(el.name);
    boxes.push({ id: el.id, kind, label, members: new Set([el.id]), holdsBoxes: false, ...rectOf(el) });
  }
  for (const b of boxes) b.holdsBoxes = boxes.some((o) => o !== b && contains(b, o) && area(o) < area(b));

  // Free text: the label of the box it sits in or right next to, a node an arrow
  // is attached to, or else a note.
  const arrows = live.filter((el) => (el.type === "arrow" || el.type === "line") && !grouped.has(el.id));
  const attached = new Set(arrows.flatMap((a) => [a.startBinding?.elementId, a.endBinding?.elementId]));
  const notes: SceneNote[] = [];
  const texts = freeTexts.filter((t) => !grouped.has(t.id)).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const t of texts) {
    const r = rectOf(t);
    const text = clean(t.text);
    const home = smallest(boxes.filter((b) => b.kind !== "text" && hasCentreOf(b, r)));
    if (home && !home.label) {
      home.label = text;
      home.members.add(t.id);
      continue;
    }
    if (attached.has(t.id)) {
      boxes.push({ id: t.id, kind: "text", label: text, members: new Set([t.id]), holdsBoxes: false, ...r });
      continue;
    }
    const icon = home
      ? undefined
      : boxes.find(
          (b) =>
            !b.label &&
            r.x < b.x + b.w &&
            r.x + r.w > b.x &&
            (Math.abs(r.y - (b.y + b.h)) <= CAPTION_PX || Math.abs(b.y - (r.y + r.h)) <= CAPTION_PX),
        );
    if (icon) {
      icon.label = text;
      icon.members.add(t.id);
      continue;
    }
    notes.push({ id: t.id, text, inside: home?.label });
  }

  const boxOf = (elementId: string | undefined) => {
    if (!elementId) return undefined;
    const container = byId.get(elementId)?.containerId;
    return boxes.find((b) => b.members.has(elementId) || (container && b.members.has(container)));
  };
  const nearest = (point: [number, number]) =>
    boxes
      .map((b) => ({ b, d: distance(point, b) }))
      .filter(({ d }) => d <= TOUCH_PX)
      // A box wins over the bigger area drawn around it.
      .sort((l, r) => Number(l.b.holdsBoxes) - Number(r.b.holdsBoxes) || l.d - r.d || area(l.b) - area(r.b))[0]?.b;

  let strokes = live.filter((el) => el.type === "freedraw" && !grouped.has(el.id)).length;
  const edges: SceneEdge[] = [];
  for (const a of arrows) {
    const points = a.points ?? [];
    if (points.length < 2) continue;
    const at = (p: readonly [number, number]): [number, number] => [a.x + p[0], a.y + p[1]];
    let from = boxOf(a.startBinding?.elementId);
    let to = boxOf(a.endBinding?.elementId);
    const guessed = !from || !to;
    from ??= nearest(at(points[0]));
    to ??= nearest(at(points[points.length - 1]));
    if (a.type === "line" && (!from || !to || from === to)) {
      strokes++; // a divider or part of a drawing, not a connection
      continue;
    }
    const heads = [Boolean(a.startArrowhead), Boolean(a.endArrowhead)];
    if (heads[0] && !heads[1]) [from, to] = [to, from];
    edges.push({
      id: a.id,
      from: from?.id,
      to: to?.id,
      label: boundText.get(a.id) ?? "",
      arrow: heads[0] && heads[1] ? "<->" : heads[0] || heads[1] ? "->" : "--",
      guessed,
    });
  }

  // Tell same-named boxes apart, and name the ones without a label.
  const names = new Map<string, string>();
  const base = (b: Box) => b.label || `unlabelled ${b.kind}`;
  for (const b of boxes) {
    const twins = boxes.filter((o) => base(o) === base(b));
    names.set(b.id, twins.length > 1 ? `${base(b)} #${twins.indexOf(b) + 1}` : base(b));
  }
  const nodes = boxes.map((b): SceneNode => {
    const around = smallest(boxes.filter((o) => o !== b && area(o) > area(b) && contains(o, b)));
    return { id: b.id, label: names.get(b.id)!, kind: b.kind, inside: around && names.get(around.id) };
  });
  return { nodes, edges, notes, strokes };
}

export type GraphSection = { title: string; items: { id: string; text: string }[] };

/** The graph as short plain lines, grouped into boxes, connections, notes and loose ends. */
export function describeSceneGraph(graph: SceneGraph): GraphSection[] {
  const nameOf = (id: string | undefined) => graph.nodes.find((n) => n.id === id)?.label ?? "(nothing)";
  const connected = new Set(graph.edges.flatMap((e) => (e.from && e.to ? [e.from, e.to] : [])));
  const joined = graph.edges.filter((e) => e.from && e.to);
  const loose = graph.edges.filter((e) => !e.from || !e.to);
  const parents = new Set(graph.nodes.map((n) => n.inside));
  const alone = graph.nodes.filter((n) => !connected.has(n.id) && !parents.has(n.label));
  const sections: GraphSection[] = [
    {
      title: "Boxes",
      items: graph.nodes.map((n) => ({
        id: n.id,
        text: `${n.label} (${n.kind})${n.inside ? `, inside ${n.inside}` : ""}`,
      })),
    },
    {
      title: "Connections",
      items: joined.map((e) => ({
        id: e.id,
        text: `${nameOf(e.from)} ${e.arrow} ${nameOf(e.to)}${e.label ? `: ${e.label}` : ""}${
          e.guessed ? " (arrow end not attached; read from its position)" : ""
        }`,
      })),
    },
    {
      title: "Arrows with a loose end",
      items: loose.map((e) => ({
        id: e.id,
        text: `${nameOf(e.from)} ${e.arrow} ${nameOf(e.to)}${e.label ? `: ${e.label}` : ""}`,
      })),
    },
    {
      title: "Boxes with no connection",
      items: graph.edges.length > 0 ? alone.map((n) => ({ id: n.id, text: n.label })) : [],
    },
    {
      title: "Text written on the canvas",
      items: graph.notes.map((n) => ({ id: n.id, text: `"${n.text}"${n.inside ? ` (inside ${n.inside})` : ""}` })),
    },
  ];
  return sections.filter((s) => s.items.length > 0);
}

/** The whole graph as one block of text; empty when nothing is drawn. */
export function sceneGraphText(graph: SceneGraph): string {
  const blocks = describeSceneGraph(graph).map((s) => `${s.title}:\n${s.items.map((i) => `- ${i.text}`).join("\n")}`);
  if (graph.strokes > 0) blocks.push(`Also: ${graph.strokes} freehand mark${graph.strokes === 1 ? "" : "s"} or loose lines.`);
  return blocks.join("\n");
}
