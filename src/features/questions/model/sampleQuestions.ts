// System design questions you can start with one click from the home page, next to
// the generated ones. Each is open-ended on purpose, like a real interview.

export type SampleQuestion = { title: string; full: string };

export const SAMPLE_QUESTIONS: SampleQuestion[] = [
  {
    title: "URL Shortener",
    full: "Design a URL shortener similar to Bitly that turns long links into short ones and redirects people quickly, even under heavy read traffic.",
  },
  {
    title: "Rate Limiter",
    full: "Design a rate limiter for a public API that caps how many requests each client can make, working across many servers.",
  },
  {
    title: "Chat App",
    full: "Design a chat app similar to WhatsApp that delivers one-to-one and group messages in real time, including to people who were offline.",
  },
  {
    title: "News Feed",
    full: "Design a news feed similar to Facebook's that shows each person recent posts from friends and pages they follow, ranked and fast to load.",
  },
  {
    title: "Ride Hailing",
    full: "Design a ride-hailing service similar to Uber that matches riders with nearby drivers and tracks trips live.",
  },
  {
    title: "Payments System",
    full: "Design a payments system similar to Stripe that lets merchants charge cards, never charges a customer twice, and keeps an accurate ledger.",
  },
  {
    title: "Video Streaming",
    full: "Design a video streaming platform similar to YouTube that lets people upload videos and watch them smoothly on any connection.",
  },
  {
    title: "Notification Service",
    full: "Design a notification service that sends push, email and SMS messages for many products, respecting each user's preferences.",
  },
];

/**
 * Problems about building AI agents. Each says "AI agent", which is how Jarvis and the
 * judge recognise them (see isAgentQuestion).
 */
export const AGENT_QUESTIONS: SampleQuestion[] = [
  {
    title: "Customer Support Agent",
    full: "Design an AI agent for an online shop that handles customer requests from start to finish, such as refunds, address changes and late deliveries, and brings in a person when it should.",
  },
  {
    title: "Coding Agent",
    full: "Design an AI coding agent that picks up bug reports from a company's issue tracker and turns them into tested code changes, ready for a developer to review.",
  },
  {
    title: "Research Agent",
    full: "Design an AI agent that takes an open question, such as whether to enter a new market, searches the web and a company's own documents, and writes a report people can rely on.",
  },
  {
    title: "Inbox Agent",
    full: "Design an AI agent that looks after a busy person's email and calendar: sorting what comes in, drafting replies, booking meetings and following up.",
  },
  {
    title: "On-Call Agent",
    full: "Design an AI agent that responds to production alerts at a large company: it finds the likely cause from logs, metrics and recent changes, and helps get the service back.",
  },
  {
    title: "Data Analyst Agent",
    full: "Design an AI agent that lets anyone in a company ask questions about its data in plain English and get answers they can make decisions on.",
  },
  {
    title: "Phone Booking Agent",
    full: "Design an AI agent that answers the phones for a chain of clinics, and books, moves and cancels appointments in a natural conversation.",
  },
  {
    title: "Agent Platform",
    full: "Design a platform that lets every team in a large company build, launch and run its own AI agents, which work with the company's internal systems.",
  },
];

/** A question picked on the home page, applied when the editor opens. */
let pending: SampleQuestion | null = null;

export function setPendingQuestion(question: SampleQuestion | null): void {
  pending = question;
}

export function takePendingQuestion(): SampleQuestion | null {
  const q = pending;
  pending = null;
  return q;
}
