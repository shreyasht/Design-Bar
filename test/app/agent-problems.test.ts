import { afterEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { isAgentQuestion } from "../../src/shared/lib/agentQuestion";
import { AGENT_QUESTIONS, SAMPLE_QUESTIONS } from "../../src/features/questions/model/sampleQuestions";
import { domains, generateQuestion } from "../../src/features/questions/api/generateQuestion";
import { buildChatbotSystemPrompt } from "../../src/features/chatbot/api/buildChatbotPrompt";
import { generateCurveball } from "../../src/features/chatbot/lib/runChatbot";
import { askForNudge } from "../../src/features/chatbot/lib/canvasNudge";
import { buildJudgePrompt, buildStrongAnswerPrompt } from "../../src/features/judge/api/buildJudgePrompt";
import { readInterview } from "../../src/features/judge/lib/timeline";
import { barFor, rubricFor } from "../../src/features/judge/model/rubric";
import { AGENT_READING_LIST } from "../../src/features/judge/model/readingList";
import { targetLevelLabels, type TargetLevel } from "../../src/entities/settings/model/types";
import { AGENT_SAMPLES, CODING_SAMPLES, SAMPLES, type Sample } from "../judge/samples";

afterEach(() => vi.restoreAllMocks());

const AGENT_AREAS = ["Agent Loop & Tools", "Agent Safety & Evaluation"];
const LEVELS = Object.keys(targetLevelLabels) as TargetLevel[];

/** Answers every AI call with this, and returns what was sent. */
function reply(content: string) {
  const sent: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    sent.push((JSON.parse(String(init?.body)) as { messages: { content: string }[] }).messages.map((m) => m.content).join("\n"));
    return new Response(JSON.stringify({ content }));
  });
  return sent;
}

describe("telling an agent problem from a classic one", () => {
  it("knows every question on the home page", () => {
    for (const q of AGENT_QUESTIONS) expect(isAgentQuestion(q.full), q.title).toBe(true);
    for (const q of SAMPLE_QUESTIONS) expect(isAgentQuestion(q.full), q.title).toBe(false);
  });

  it.each([
    ["Design an AI-powered customer support agent for a bank.", true],
    ["Design an LLM agent that files expenses.", true],
    ["Design a multi-agent system that plans trips.", true],
    ["Design an agentic checkout.", true],
    ["Design a call routing system for support agents.", false],
    ["Design an AI tool that helps support agents answer faster.", false],
    ["Design a chat app for estate agents.", false],
    ["Design an AI chatbot used by agents in a call centre.", false],
    ["Design a system that detects fraud with AI.", false],
    ["", false],
  ])("%s", (question, expected) => {
    expect(isAgentQuestion(question)).toBe(expected);
  });
});

describe("generating an agent problem", () => {
  it("is one of the domains, and asks for an AI agent without giving away what's hard", async () => {
    expect(domains).toContain("AI Agents");
    const sent = reply('{"title": "Claims Agent", "full": "Design an AI agent that settles small insurance claims."}');
    const question = await generateQuestion({ domain: "AI Agents" });
    expect(question).toEqual({ title: "Claims Agent", full: "Design an AI agent that settles small insurance claims." });
    expect(sent[0]).toContain('"Design an AI agent that [does this job]');
    expect(sent[0]).not.toContain("similar to [one product]");
  });

  it("always ends up as a question that counts as one", async () => {
    reply('{"title": "Claims Handler", "full": "Design a system that settles small insurance claims."}');
    expect(isAgentQuestion((await generateQuestion({ domain: "AI Agents" })).full)).toBe(true);
  });

  it("finds the question when the AI adds words or a code block around it", async () => {
    const question = '{"title": "Seat Booking", "full": "Design a seat booking system."}';
    for (const text of [`Here you go:\n${question}\nGood luck!`, `\`\`\`json\n${question}\n\`\`\``]) {
      reply(text);
      expect(await generateQuestion({ domain: "Booking & Scheduling" })).toEqual(JSON.parse(question));
    }
    reply("Sorry, I can't.");
    await expect(generateQuestion({ domain: "Booking & Scheduling" })).rejects.toThrow("Please try again");
  });

  it("leaves the other domains as they were", async () => {
    const sent = reply('{"title": "Seat Booking", "full": "Design a seat booking system."}');
    expect((await generateQuestion({ domain: "Booking & Scheduling" })).full).toBe("Design a seat booking system.");
    expect(sent[0]).toContain("similar to [one product]");
    expect(sent[0]).not.toContain("AI agent");
  });
});

describe("Hobbs on an agent problem", () => {
  const agent = AGENT_QUESTIONS[0].full;
  const classic = SAMPLE_QUESTIONS[0].full;

  it("probes what's hard about agents, and keeps it to himself", () => {
    const prompt = buildChatbotSystemPrompt(agent);
    for (const topic of ["Tools and access", "what ends a run", "Context and memory", "Quality", "tells it to do something else", "wait for a person", "runs twice", "what it costs", "explain one bad run"]) {
      expect(prompt).toContain(topic);
    }
    expect(prompt).toContain("Never read it out or say what they haven't covered");
    // The rules every interview has are still there.
    expect(prompt).toContain("Never propose a design");
    expect(buildChatbotSystemPrompt(classic)).not.toMatch(/agent/i);
  });

  it("brings a curveball that fits, also when the AI can't write one", async () => {
    const sent = reply("A tool is down. What now?");
    await generateCurveball(agent, []);
    await generateCurveball(classic, []);
    expect(sent[0]).toContain("a model update that makes results worse");
    expect(sent[1]).toContain("a 10x traffic spike, a region or dependency outage");
    reply(" ");
    expect(await generateCurveball(agent, [])).toMatch(/model|agent|task/);
  });

  it("doesn't let a nudge name a safeguard nobody mentioned", async () => {
    const ask = (question: string, said: string) =>
      askForNudge({
        question,
        history: [{ role: "user", text: said, timestamp: "" }] as never,
        look: { before: "", canvas: "Connections:\n- Agent -> Refunds" },
        levelLabel: "Staff Engineer",
        interviewerName: "Hobbs",
      });
    reply("NUDGE: Should a person approve that before it goes to Refunds?");
    expect(await ask(agent, "The agent calls Refunds.")).toBeUndefined();
    expect(await ask(agent, "A person has to approve big ones.")).toContain("approve");
    expect(await ask(classic, "The agent calls Refunds.")).toContain("approve");
  });
});

describe("judging an agent problem", () => {
  const prompt = (s: Sample) =>
    [...buildStrongAnswerPrompt(s.session.question!, s.level, s.session.coding), ...buildJudgePrompt(s.session, readInterview(s.session), [], s.level)]
      .map((m) => m.content)
      .join("\n");

  it.each(LEVELS)("adds two areas with a full rubric at %s level, and keeps the others", (level) => {
    const [agent, classic] = [AGENT_SAMPLES[0], SAMPLES[0]].map((s) => rubricFor(level, s.session));
    expect(agent.map((a) => a.name)).toEqual([...classic.map((a) => a.name), ...AGENT_AREAS]);
    for (const area of agent.filter((a) => AGENT_AREAS.includes(a.name))) {
      expect(area.below).toMatch(/1: .*2: /);
      expect(barFor(area, level).length).toBeGreaterThan(20);
      expect(area.above).toMatch(/4: .*5: /);
    }
  });

  it("tells the judge how to read the other areas, and offers the agent reading", () => {
    for (const s of AGENT_SAMPLES) {
      expect(prompt(s)).toContain("This question is about building an AI agent. Two areas");
      expect(prompt(s)).toContain("It's about building an AI agent, so cover the agent itself");
      for (const topic of Object.keys(AGENT_READING_LIST)) expect(prompt(s)).toContain(`  ${topic}: `);
    }
  });

  it("finds the deep dive, which sounds different here", () => {
    for (const s of AGENT_SAMPLES) {
      expect(readInterview(s.session).phases.map((p) => p.title)).toEqual(["Requirements and scope", "Estimates", "High-level design", "Deep dive", "Wrap-up"]);
    }
  });

  it("changes nothing for classic and coding problems", () => {
    for (const s of [...SAMPLES, ...CODING_SAMPLES]) expect(prompt(s)).not.toMatch(/\bagents?\b|prompt-injection/i);
  });
});
