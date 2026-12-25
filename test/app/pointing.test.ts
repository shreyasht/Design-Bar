// Which box Hobbs is asking about, from what he says.
import { describe, expect, it } from "vitest";
import "./setup";
import type { ChatbotMessage } from "../../src/entities/chatbot";
import { boxesAskedAbout, designOpening, openQuestion } from "../../src/features/chatbot";
import { REASK_INSTRUCTION, checkInLine, takeYourTimeLine } from "../../src/features/chatbot/lib/turnTaking";
import { designNow } from "../../src/features/chatbot/api/buildChatbotPrompt";
import { QUESTIONS } from "../../src/features/questions";
import { buildSceneGraph } from "../../src/shared/lib/canvas/sceneGraph";
import { shape, text } from "../judge/builder";

const draw = (...labels: string[]) =>
  buildSceneGraph(labels.flatMap((l, i) => [shape(l, i * 300, 0), text(`${l}-t`, l, 0, 0, { containerId: l })])).nodes;
const shortener = draw("Client", "Link service", "Redis cache", "Postgres");
const about = (line: string, nodes = shortener) => boxesAskedAbout(line, nodes);

describe("the box Hobbs is asking about", () => {
  it("is the one he names in his question", () => {
    expect(about("Okay. What happens to Postgres if the writes triple?")).toEqual(["Postgres"]);
    expect(about("One link goes viral. How does your Redis cache cope?")).toEqual(["Redis cache"]);
    expect(about("The Link service looks fine. What's in Postgres's tables?")).toEqual(["Postgres"]);
    expect(about("Walk me through the Link service.")).toEqual(["Link service"]);
  });

  it("is found by the short name he'd use, if only one box has it", () => {
    expect(about("What happens when the cache restarts?")).toEqual(["Redis cache"]);
    expect(about("What happens when the cache restarts?", draw("Redis cache", "Cache invalidator"))).toEqual([]);
    expect(about("What fills the cache invalidator?", draw("Cache", "Cache invalidator"))).toEqual(["Cache invalidator"]);
  });

  it("can be named just before the question", () => {
    expect(about("I see your Redis cache in front. What happens when it restarts?")).toEqual(["Redis cache"]);
    expect(about("Postgres, okay. How many links do you expect a day?")).toEqual([]);
  });

  it("can be two boxes, but not the whole design", () => {
    expect(about("How do the Redis cache and Postgres stay in step?")).toEqual(["Redis cache", "Postgres"]);
    expect(about("What if Postgres, the Link service and the Redis cache are in different regions?")).toEqual([]);
  });

  it("is none when he names no box, so nothing is given away", () => {
    for (const line of [
      "What happens if two people shorten the same link at once?",
      "Where does this break first?",
      "What happens when the database is down?",
      "Okay, Postgres makes sense.",
      "How do you know a user is who they say?",
    ]) {
      expect(about(line, [...shortener, ...draw("User")]), line).toEqual([]);
    }
  });

  it("isn't guessed between boxes with the same name or without one", () => {
    const two = [...draw("Server"), ...draw("Server")].map((n, i) => ({ ...n, id: `s${i}`, label: `Server #${i + 1}` }));
    expect(about("What if a server dies?", two)).toEqual([]);
    expect(about("What if server #2 dies?", two)).toEqual(["s1"]);
    expect(about("What is this unlabelled rectangle?", buildSceneGraph([shape("a", 0, 0)]).nodes)).toEqual([]);
  });

  it("reads names with notes in them, but not half a name", () => {
    expect(about("Why Kafka?", draw("Kafka (3 brokers)", "Users table"))).toEqual(["Kafka (3 brokers)"]);
    expect(about("Why does the clientele matter?")).toEqual([]);
    expect(about("Okay. Does Node.js keep up?", draw("Node.js"))).toEqual(["Node.js"]);
  });
});

describe("the question that's still open", () => {
  const said = (...lines: [ChatbotMessage["role"], string][]) =>
    openQuestion(lines.map(([role, t]) => ({ role, text: t, timestamp: "", elapsedMs: 0, source: "text" })));
  const question = "What happens when the cache restarts?";

  it("ends with your answer", () => {
    expect(said(["assistant", question])).toBe(question);
    expect(said(["assistant", question], ["user", "It fills up again."])).toBeUndefined();
    expect(said(["assistant", question], ["user", "It fills up again."], ["assistant", "Okay, go on."])).toBeUndefined();
  });

  it("stays while you think, and when he only mentions the time", () => {
    for (const seed of [0, 0.4, 0.9]) {
      expect(
        said(["assistant", question], ["user", "Let me think."], ["assistant", takeYourTimeLine(undefined, seed)], ["assistant", checkInLine(undefined, seed)]),
      ).toBe(question);
    }
    expect(said(["assistant", question], ["assistant", "We have ten minutes left."])).toBe(question);
  });

  it("is replaced by his next one, and never heard when you cut him off", () => {
    expect(said(["assistant", question], ["assistant", "Traffic just doubled. What breaks?"])).toBe("Traffic just doubled. What breaks?");
    expect(said(["user", "And then the cache."], ["assistant", "What happens when the cache \u2014"])).toBeUndefined();
  });

  it("isn't the welcome", () => {
    for (const q of QUESTIONS) expect(said(["assistant", designOpening("Hobbs", q.title, q.full)]), q.title).toBeUndefined();
  });
});

it("asks Hobbs to use the names on the boxes", () => {
  expect(designNow(undefined, "Boxes:\n- Redis cache")).toContain("call it by the name they wrote on it");
  expect(REASK_INSTRUCTION).toContain("Keep the name of any part you asked about.");
});
