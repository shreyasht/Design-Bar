import { chatCompletion } from "../../../shared/lib/ai/chatCompletion";
import type { ChatbotMessage } from "../../../entities/chatbot";
import {
  buildChatbotMessages,
  buildChatbotSystemPrompt,
  type InterviewTiming,
} from "../api/buildChatbotPrompt";

export async function askChatbot(
  apiKey: string,
  model: string,
  interviewQuestion: string,
  history: ChatbotMessage[],
  question: string,
  timing?: InterviewTiming,
  levelLabel?: string,
  interviewerName?: string,
  onDelta?: (text: string) => void,
  /** The canvas as text (see sceneGraph.ts), so he can follow the drawing. */
  canvas?: string,
): Promise<string> {
  const systemPrompt = buildChatbotSystemPrompt(interviewQuestion, timing, levelLabel, interviewerName, canvas);
  const messages = buildChatbotMessages(systemPrompt, history, question);
  return chatCompletion(apiKey, model, messages, {
    temperature: 0.6,
    maxTokens: 250,
    onDelta,
  });
}

const FALLBACK_CURVEBALLS = [
  "Okay, let's change things up. Traffic just went up ten times overnight because of a big marketing launch. What breaks first in your design, and what would you change?",
  "Here's a twist. One of your regions just went down completely. What happens to users right now, and how would you handle it?",
  "Let's add a constraint. Finance wants infrastructure costs cut by half next quarter. Where would you look first?",
  "New requirement from product: this now has to work for users in Europe with their data staying in Europe. How does that change your design?",
];

/** One realistic mid-interview change, phrased by the interviewer. Falls back to a stock one. */
export async function generateCurveball(
  apiKey: string,
  model: string,
  interviewQuestion: string,
  history: ChatbotMessage[],
): Promise<string> {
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
            "You are a human system design interviewer. Partway through the interview you introduce exactly one realistic curveball that tests how the candidate adapts: for example a 10x traffic spike, a region or dependency outage, a new requirement (compliance, data residency, a new feature), or a cost cut. Pick one that fits this problem and puts pressure on the design discussed so far. Don't suggest how to solve it. Reply with only what you'd say aloud: two short sentences in plain spoken English, ending with a question. No markdown.",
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
  return FALLBACK_CURVEBALLS[Math.floor(Math.random() * FALLBACK_CURVEBALLS.length)];
}
