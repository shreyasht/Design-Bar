// Builds made-up interviews for the judge tests: what was said, what the
// interviewer asked and what was drawn, each at a time on the interview clock.

import type { InteractionEvent, RecordingSession } from "../../src/entities/recording";
import { runSummary, type CodingRecord, type CodeRun, type TestOutcome } from "../../src/entities/coding";
import { themeOf, type LeadershipQuestion } from "../../src/entities/leadership";
import type { ExcalidrawElementData } from "../../src/shared/types";

export type El = ExcalidrawElementData;

/** "12:30" -> milliseconds. */
export function ms(clock: string): number {
  const [m, s] = clock.split(":").map(Number);
  return (m * 60 + s) * 1000;
}

export function shape(id: string, x: number, y: number, extra: Partial<El> = {}): El {
  return { id, type: "rectangle", x, y, width: 160, height: 80, ...extra } as El;
}
export function text(id: string, value: string, x: number, y: number, extra: Partial<El> = {}): El {
  return { id, type: "text", text: value, x, y, width: value.length * 8, height: 25, ...extra } as El;
}
/** An arrow attached to both boxes, the way Excalidraw stores it. */
export function arrow(id: string, from: string, to: string, extra: Partial<El> = {}): El {
  return {
    id,
    type: "arrow",
    x: 0,
    y: 0,
    width: 100,
    height: 0,
    points: [
      [0, 0],
      [100, 0],
    ],
    startBinding: { elementId: from, focus: 0, gap: 1 },
    endBinding: { elementId: to, focus: 0, gap: 1 },
    endArrowhead: "arrow",
    ...extra,
  } as El;
}

export class InterviewBuilder {
  private events: InteractionEvent[] = [];
  private elements: El[] = [];
  private speech: { startMs: number; endMs: number; text: string }[] = [];
  private curveballAt?: { atMs: number; text: string };
  private coding?: CodingRecord;
  private nudges: string[] = [];
  private leadership?: LeadershipQuestion[];

  constructor(private info: { id: string; title: string; question: string; minutes: number }) {}

  private event(at: string, action: InteractionEvent["action"], summary: string, el?: El): void {
    this.events.push({ seq: 0, elapsedMs: ms(at), action, summary, elementId: el?.id, elementType: el?.type });
  }

  say(at: string, words: string): this {
    this.speech.push({ startMs: ms(at), endMs: ms(at) + words.split(" ").length * 400, text: words });
    this.event(at, "speech", words);
    return this;
  }

  asks(at: string, words: string): this {
    this.event(at, "interviewer_response", words);
    return this;
  }

  /** What he says because of the clock, e.g. with key "five-left-45". */
  clock(at: string, key: string, words: string): this {
    this.nudges.push(key);
    this.event(at, "interviewer_pacing", words);
    return this;
  }

  /** What they typed to their AI partner. */
  asksPartner(at: string, words: string): this {
    this.event(at, "partner_asked", words);
    return this;
  }

  partner(at: string, words: string): this {
    this.event(at, "partner_replied", words);
    return this;
  }

  /** The whole code after the AI partner wrote something into it. */
  partnerCode(at: string, code: string): this {
    this.code(at, code);
    this.events[this.events.length - 1].by = "partner";
    return this;
  }

  curveball(at: string, words: string): this {
    this.curveballAt = { atMs: ms(at), text: words };
    this.event(at, "interviewer_curveball", words);
    return this;
  }

  box(at: string, id: string, label: string, x: number, y: number, extra: Partial<El> = {}): this {
    const el = shape(id, x, y, extra);
    this.elements.push(el, text(`${id}-label`, label, x + 10, y + 25, { containerId: id }));
    this.event(at, "element_created", `Created ${el.type} at (${x}, ${y})`, el);
    return this;
  }

  arrow(at: string, from: string, to: string, label = ""): this {
    const el = arrow(`${from}-${to}`, from, to);
    this.elements.push(el);
    if (label) this.elements.push(text(`${el.id}-label`, label, 0, 0, { containerId: el.id }));
    this.event(at, "element_created", "Created arrow at (0, 0)", el);
    return this;
  }

  note(at: string, id: string, words: string, x: number, y: number): this {
    const el = text(id, words, x, y);
    this.elements.push(el);
    this.event(at, "element_created", `Created text "${words}" at (${x}, ${y})`, el);
    return this;
  }

  /** Makes this a leadership round, with these questions planned. */
  round(questions: LeadershipQuestion[]): this {
    this.leadership = questions;
    this.info.question = questions.map((q) => `${themeOf(q.theme).title}: ${q.question}`).join("\n");
    return this;
  }

  /** Makes this a coding interview. */
  solving(coding: CodingRecord): this {
    this.coding = { ...coding, code: coding.startCode };
    return this;
  }

  /** The whole code as it stood at this moment. */
  code(at: string, code: string): this {
    this.coding!.code = code;
    this.event(at, "code_changed", "Code changed");
    this.events[this.events.length - 1].code = code;
    return this;
  }

  /** A test run with this many tests passed; `failed` are the ones that weren't. */
  run(at: string, passed: { example: number; hidden: number }, failed: Partial<TestOutcome>[] = [], of?: CodeRun["of"]): this {
    const pass = (group: "example" | "hidden") => (_: unknown, i: number): TestOutcome => ({ name: `${group} ${i + 1}`, group, status: "passed", input: "x = 1", expected: "1", output: "1" });
    const run: CodeRun = {
      status: "ok",
      printed: "",
      ms: 900,
      ...(of && { of }),
      tests: [
        ...Array.from({ length: passed.example }, pass("example")),
        ...Array.from({ length: passed.hidden }, pass("hidden")),
        ...failed.map((f): TestOutcome => ({ name: "case", group: "hidden", status: "failed", input: "x = 1", ...f })),
      ],
    };
    this.event(at, "code_run", runSummary(run));
    this.events[this.events.length - 1].run = run;
    return this;
  }

  /** Nudging boxes around, which long sessions are full of. */
  fidget(at: string, times: number, id: string): this {
    for (let i = 0; i < times; i++) {
      this.event(at, "element_moved", `Moved rectangle from (${i}, 0) to (${i + 1}, 0)`, shape(id, 0, 0));
    }
    return this;
  }

  build(): RecordingSession {
    const events = [...this.events]
      .sort((a, b) => (a.elapsedMs ?? 0) - (b.elapsedMs ?? 0))
      .map((e, i) => ({ ...e, seq: i + 1 }));
    const startedAt = "2026-01-05T10:00:00.000Z";
    const durationMs = this.info.minutes * 60_000;
    return {
      schemaVersion: "1.3",
      app: "system-design-ai",
      sessionId: this.info.id,
      canvasId: `canvas-${this.info.id}`,
      canvasName: this.info.title,
      question: this.info.question,
      startedAt,
      endedAt: new Date(Date.parse(startedAt) + durationMs).toISOString(),
      durationMs,
      eventCount: events.length,
      events,
      finalScene: { elements: this.elements },
      ...(this.coding && { coding: this.coding }),
      transcription: this.speech,
      interview: {
        baseMinutes: this.leadership?.length === 1 ? 20 : 45,
        ...(this.leadership && { leadership: this.leadership }),
        extensions: 0,
        nudges: this.nudges,
        ...(this.curveballAt && { curveball: this.curveballAt }),
      },
    };
  }
}
