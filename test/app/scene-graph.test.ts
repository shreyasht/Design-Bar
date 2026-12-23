import { describe, expect, it } from "vitest";
import { buildSceneGraph, sceneGraphText } from "../../src/shared/lib/canvas/sceneGraph";
import { arrow, shape, text, type El } from "../judge/builder";

const label = (id: string, value: string) => text(`${id}-t`, value, 0, 0, { containerId: id });
const read = (elements: El[], question?: string) => sceneGraphText(buildSceneGraph(elements, { question }));

describe("canvas as a graph", () => {
  it("names boxes from their text and says which arrow goes where", () => {
    const out = read([
      shape("a", 0, 0),
      label("a", "API\nGateway"),
      shape("b", 400, 0, { type: "ellipse" }),
      label("b", "Redis"),
      arrow("ab", "a", "b"),
      text("ab-t", "reads", 0, 0, { containerId: "ab" }),
    ]);
    expect(out).toContain("- API Gateway (rectangle)");
    expect(out).toContain("- Redis (ellipse)");
    expect(out).toContain("- API Gateway -> Redis: reads");
  });

  it("follows arrowheads: reversed, both ways and none", () => {
    const boxes = [shape("a", 0, 0), label("a", "A"), shape("b", 400, 0), label("b", "B")];
    const edge = (extra: Partial<El>) => buildSceneGraph([...boxes, arrow("e", "a", "b", extra)]).edges[0];
    expect(edge({ startArrowhead: "arrow", endArrowhead: null })).toMatchObject({ from: "b", to: "a", arrow: "->" });
    expect(edge({ startArrowhead: "arrow" }).arrow).toBe("<->");
    // Saved recordings leave an empty arrowhead out altogether.
    expect(edge({ endArrowhead: undefined }).arrow).toBe("--");
  });

  it("reads an unattached arrow from its position, and says so", () => {
    const out = read([
      shape("a", 0, 0),
      label("a", "App"),
      shape("b", 400, 0),
      label("b", "Queue"),
      arrow("e", "a", "b", {
        startBinding: null,
        endBinding: null,
        x: 170,
        y: 40,
        points: [
          [0, 0],
          [220, 0],
        ],
      }),
    ]);
    expect(out).toContain("App -> Queue (arrow end not attached; read from its position)");
  });

  it("lists arrows that touch nothing and boxes left unconnected", () => {
    const out = read([
      shape("a", 0, 0),
      label("a", "App"),
      shape("b", 400, 0),
      label("b", "Queue"),
      shape("c", 800, 900),
      label("c", "Analytics"),
      arrow("e", "a", "b"),
      arrow("f", "a", "gone", { endBinding: null, x: 80, y: 80, points: [[0, 0], [0, 400]] }),
    ]);
    expect(out).toMatch(/Arrows with a loose end:\n- App -> \(nothing\)/);
    expect(out).toMatch(/Boxes with no connection:\n- Analytics/);
  });

  it("reads loose text as a label, a node or a note", () => {
    const graph = buildSceneGraph([
      shape("a", 0, 0),
      text("inside", "Load Balancer", 20, 25),
      shape("icon", 400, 0, { type: "image" }),
      text("caption", "S3", 440, 90),
      text("actor", "Mobile user", 0, 400),
      arrow("e", "actor", "a"),
      text("note", "100M users, 10:1 reads", 700, 700),
    ]);
    expect(graph.nodes.map((n) => n.label)).toEqual(["Load Balancer", "S3", "Mobile user"]);
    expect(graph.edges[0]).toMatchObject({ from: "actor", to: "a" });
    expect(graph.notes).toEqual([{ id: "note", text: "100M users, 10:1 reads", inside: undefined }]);
  });

  it("knows what's drawn inside a bigger box, and prefers the inner box for a loose arrow", () => {
    const graph = buildSceneGraph([
      shape("vpc", 0, 0, { width: 900, height: 600 }),
      text("vpc-title", "Region A", 10, 10),
      shape("a", 100, 200),
      label("a", "Service"),
      shape("b", 500, 200),
      label("b", "DB"),
      arrow("e", "a", "b", { startBinding: null, endBinding: null, x: 270, y: 240, points: [[0, 0], [220, 0]] }),
    ]);
    expect(graph.nodes.find((n) => n.label === "DB")?.inside).toBe("Region A");
    expect(graph.edges[0]).toMatchObject({ from: "a", to: "b", guessed: true });
  });

  it("treats a grouped library icon as one box", () => {
    const g = { groupIds: ["inner", "icon-1"] };
    const graph = buildSceneGraph([
      shape("i1", 0, 0, { ...g, width: 60, height: 20 }),
      shape("i2", 0, 20, { ...g, width: 60, height: 60 }),
      { ...shape("i3", 0, 30), type: "line", groupIds: ["icon-1"] },
      text("i4", "Postgres", 0, 90, { groupIds: ["icon-1"] }),
      shape("a", 400, 0),
      label("a", "API"),
      arrow("e", "a", "i2"),
    ]);
    expect(graph.nodes.map((n) => n.label)).toEqual(["Postgres", "API"]);
    expect(graph.edges[0]).toMatchObject({ from: "a", to: "icon-1", guessed: false });
    expect(graph.strokes).toBe(0);
  });

  it("numbers same-named boxes, skips deleted ones and leaves the question out", () => {
    const question = "Design a URL shortener that is fast.";
    const out = read(
      [
        text("q", "Design a URL shortener\nthat is fast.", 0, 0),
        shape("a", 0, 100),
        label("a", "Worker"),
        shape("b", 400, 100),
        label("b", "Worker"),
        shape("c", 800, 100),
        shape("d", 0, 900, { isDeleted: true }),
        { ...shape("e", 0, 900), type: "freedraw" },
      ],
      question,
    );
    expect(out).toContain("Worker #1");
    expect(out).toContain("Worker #2");
    expect(out).toContain("unlabelled rectangle");
    expect(out).not.toContain("URL shortener");
    expect(out).toContain("1 freehand mark");
    expect(read([])).toBe("");
  });
});
