import { chatCompletion } from "../../../shared/lib/ai/chatCompletion";
import type { ChatbotMessage } from "../../../entities/chatbot";
import type { CodeKind } from "../../../entities/coding";
import type { LeadershipQuestion } from "../../../entities/leadership";
import type { Personality } from "../../../entities/personality";
import { targetLevelLabels, type TargetLevel } from "../../../entities/settings/model/types";
import { isAgentQuestion } from "../../../shared/lib/agentQuestion";
import { buildCodingSystemPrompt, codingNow } from "../api/buildCodingPrompt";
import { buildLeadershipSystemPrompt, leadershipNow } from "../api/buildLeadershipPrompt";
import { buildLowLevelSystemPrompt, lowLevelNow } from "../api/buildLowLevelPrompt";
import { mannerSection } from "../api/personalities";
import {
  buildChatbotMessages,
  buildChatbotSystemPrompt,
  designNow,
  type InterviewTiming,
} from "../api/buildChatbotPrompt";

/** Set in every interview but system design. */
export type Round = { kind: CodeKind; partner?: boolean } | { kind: "leadership"; questions: LeadershipQuestion[] };

export async function askChatbot(
  apiKey: string,
  model: string,
  interviewQuestion: string,
  history: ChatbotMessage[],
  question: string,
  timing?: InterviewTiming,
  level: TargetLevel = "em",
  interviewerName?: string,
  onDelta?: (text: string) => void,
  /** The canvas as text (see sceneGraph.ts), so he can follow the drawing; the code where you write code. */
  canvas?: string,
  round?: Round,
  signal?: AbortSignal,
  personality?: Personality,
): Promise<string> {
  const lowLevel = round?.kind === "low-level-design";
  const systemPrompt =
    round?.kind === "leadership"
      ? buildLeadershipSystemPrompt(round.questions, level, interviewerName)
      : round
        ? (lowLevel ? buildLowLevelSystemPrompt : buildCodingSystemPrompt)(interviewQuestion, targetLevelLabels[level], interviewerName, level, round.partner)
        : buildChatbotSystemPrompt(interviewQuestion, level, interviewerName);
  const now = round?.kind === "leadership" ? leadershipNow(round.questions, timing) : (lowLevel ? lowLevelNow : round ? codingNow : designNow)(timing, canvas);
  const messages = buildChatbotMessages(systemPrompt + mannerSection(personality), history, question, now);
  return chatCompletion(apiKey, model, messages, {
    temperature: 0.6,
    maxTokens: 250,
    onDelta,
    signal,
  });
}

/** One change to a coding question that's been solved, for questions that don't bring their own. */
export async function generateFollowUp(apiKey: string, model: string, question: string, code: string): Promise<string> {
  try {
    const text = await chatCompletion(
      apiKey,
      model,
      [
        {
          role: "system",
          content:
            "You are a human coding interviewer. The candidate has a working solution. Ask one realistic follow-up that changes the question a little and tests how their solution adapts: for example a new constraint, input that arrives over time, or data that doesn't fit in memory. Don't hint at how to solve it and don't comment on their code. Reply with only what you'd say aloud: two short sentences in plain spoken English, ending with a question. No markdown, no code.",
        },
        { role: "user", content: `The question:\n${question}\n\nTheir code:\n${code}\n\nWhat follow-up do you ask?` },
      ],
      { temperature: 0.7, maxTokens: 150 },
    );
    if (text.trim()) return text.trim();
  } catch (err) {
    console.warn("Couldn't write a follow-up, using a stock one:", err);
  }
  return "Good. Now imagine the input is far too big to fit in memory. What would you change?";
}

const FALLBACK_CURVEBALLS = [
  "Okay, let's change things up. Traffic just went up ten times overnight because of a big marketing launch. What breaks first in your design, and what would you change?",
  "Here's a twist. One of your regions just went down completely. What happens to users right now, and how would you handle it?",
  "Let's add a constraint. Finance wants infrastructure costs cut by half next quarter. Where would you look first?",
  "New requirement from product: this now has to work for users in Europe with their data staying in Europe. How does that change your design?",
];

const AGENT_FALLBACK_CURVEBALLS = [
  "Okay, let's change things up. The company behind your model shipped an update overnight, and this morning one task in ten comes out wrong. What do you do today, and what would you change?",
  "Here's a twist. Someone hid instructions in a document your agent reads, and it followed them. What could it have done in your design, and what would you change?",
  "Let's add a constraint. Finance says each task costs three times what they planned. Where does the money go, and what would you change first?",
  "New requirement from product: the agent should now finish the job by itself at night, when nobody is around to ask. How does that change your design?",
];

const CURVEBALLS = "a 10x traffic spike, a region or dependency outage, a new requirement (compliance, data residency, a new feature), or a cost cut";
const AGENT_CURVEBALLS =
  "a model update that makes results worse, instructions hidden in something the agent reads, a tool or the model being down for hours, ten times the tasks, a new action that can't be undone, an auditor asking why the agent did something, or a cost cut";

/** One realistic mid-interview change, phrased by the interviewer. Falls back to a stock one. */
export async function generateCurveball(
  apiKey: string,
  model: string,
  interviewQuestion: string,
  history: ChatbotMessage[],
): Promise<string> {
  const forAgents = isAgentQuestion(interviewQuestion);
  const conversation = history
    .slice(-12)
    .map((m) => `${m.role === "user" ? "Candidate" : "Interviewer"}: ${m.text}`)
    .join("\n");
  try {
    const text = await chatCompletion(
      apiKey,
      model,
      [
        {
          role: "system",
          content:
            `You are a human system design interviewer. Partway through the interview you introduce exactly one realistic curveball that tests how the candidate adapts: for example ${forAgents ? AGENT_CURVEBALLS : CURVEBALLS}. Pick one that fits this problem and puts pressure on the design discussed so far. Don't suggest how to solve it. Reply with only what you'd say aloud: two short sentences in plain spoken English, ending with a question. No markdown.`,
        },
        {
          role: "user",
          content: `Interview question: ${interviewQuestion || "(not stated)"}\n\nConversation so far:\n${conversation || "(none yet)"}\n\nWhat curveball do you introduce now?`,
        },
      ],
      { temperature: 0.8, maxTokens: 150 },
    );
    const trimmed = text.trim();
    if (trimmed) return trimmed;
  } catch (err) {
    console.warn("Curveball generation failed, using a stock one:", err);
  }
  const stock = forAgents ? AGENT_FALLBACK_CURVEBALLS : FALLBACK_CURVEBALLS;
  return stock[Math.floor(Math.random() * stock.length)];
}
