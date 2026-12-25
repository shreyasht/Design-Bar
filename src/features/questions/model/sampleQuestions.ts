// The system design problems on the Problems page. Each is open-ended on purpose, like a
// real interview, and in our own words. People go by a problem's number, so it never
// changes: new problems take the next free one, whichever list they're in.

export type SampleQuestion = { number: number; title: string; topic: string; full: string };

export const SAMPLE_QUESTIONS: SampleQuestion[] = [
  {
    number: 1,
    title: "URL Shortener",
    topic: "Building blocks",
    full: "Design a URL shortener similar to Bitly that turns long links into short ones and redirects people quickly, even under heavy read traffic.",
  },
  {
    number: 2,
    title: "Rate Limiter",
    topic: "Building blocks",
    full: "Design a rate limiter for a public API that caps how many requests each client can make, working across many servers.",
  },
  {
    number: 3,
    title: "Chat App",
    topic: "Messaging and social",
    full: "Design a chat app similar to WhatsApp that delivers one-to-one and group messages in real time, including to people who were offline.",
  },
  {
    number: 4,
    title: "News Feed",
    topic: "Messaging and social",
    full: "Design a news feed similar to Facebook's that shows each person recent posts from friends and pages they follow, ranked and fast to load.",
  },
  {
    number: 5,
    title: "Ride Hailing",
    topic: "Places and travel",
    full: "Design a ride-hailing service similar to Uber that matches riders with nearby drivers and tracks trips live.",
  },
  {
    number: 6,
    title: "Payments System",
    topic: "Shopping and money",
    full: "Design a payments system similar to Stripe that lets merchants charge cards, never charges a customer twice, and keeps an accurate ledger.",
  },
  {
    number: 7,
    title: "Video Streaming",
    topic: "Video and files",
    full: "Design a video streaming platform similar to YouTube that lets people upload videos and watch them smoothly on any connection.",
  },
  {
    number: 8,
    title: "Notification Service",
    topic: "Messaging and social",
    full: "Design a notification service that sends push, email and SMS messages for many products, respecting each user's preferences.",
  },
  {
    number: 9,
    title: "File Sync",
    topic: "Video and files",
    full: "Design a file storage service similar to Dropbox that keeps a person's files the same on all their devices and lets them share folders.",
  },
  {
    number: 10,
    title: "Collaborative Editor",
    topic: "Video and files",
    full: "Design a document editor similar to Google Docs where many people can type in the same document at once and see each other's changes.",
  },
  {
    number: 11,
    title: "Video Calls",
    topic: "Video and files",
    full: "Design a video calling service similar to Zoom that works for two people or a meeting of hundreds, on good and bad connections.",
  },
  {
    number: 12,
    title: "Live Comments",
    topic: "Messaging and social",
    full: "Design a live comments feature similar to Twitch's, where huge audiences post and read messages while they watch a stream.",
  },
  {
    number: 13,
    title: "Ticket Booking",
    topic: "Shopping and money",
    full: "Design a ticket booking site similar to Ticketmaster that sells numbered seats for concerts, including the minute a famous tour goes on sale.",
  },
  {
    number: 14,
    title: "Online Store",
    topic: "Shopping and money",
    full: "Design an online store similar to Amazon that lets people browse products, fill a cart and check out, without selling what's out of stock.",
  },
  {
    number: 15,
    title: "Money Transfer",
    topic: "Shopping and money",
    full: "Design a mobile app similar to Google Pay that lets people send money to each other's bank accounts in seconds and look back at every transfer.",
  },
  {
    number: 16,
    title: "Nearby Places",
    topic: "Places and travel",
    full: "Design a service similar to Yelp that finds good places near you, such as cafes open now, with details and reviews that stay up to date.",
  },
  {
    number: 17,
    title: "Search Autocomplete",
    topic: "Search",
    full: "Design the suggestions that appear as people type in a search box similar to Google's, so they feel instant and follow what's popular now.",
  },
  {
    number: 18,
    title: "Web Crawler",
    topic: "Search",
    full: "Design a web crawler that visits billions of pages for a search engine, keeps its copies fresh and is polite to the sites it visits.",
  },
  {
    number: 19,
    title: "Key-Value Store",
    topic: "Building blocks",
    full: "Design a key-value store similar to DynamoDB that spreads its data over many machines and keeps working when some of them fail.",
  },
  {
    number: 20,
    title: "Message Queue",
    topic: "Building blocks",
    full: "Design a message queue similar to Kafka that lets a company's services pass events to each other, even when some of them are slow or down.",
  },
  {
    number: 21,
    title: "Job Scheduler",
    topic: "Building blocks",
    full: "Design a job scheduler that runs millions of tasks for other teams, some once and some on a timetable, each at the right time.",
  },
  {
    number: 22,
    title: "Game Leaderboard",
    topic: "Data at scale",
    full: "Design a leaderboard for an online game with millions of players that shows the top scores and each player's own rank as games finish.",
  },
  {
    number: 23,
    title: "Metrics Monitoring",
    topic: "Data at scale",
    full: "Design a monitoring system similar to Datadog that collects metrics from thousands of servers, draws dashboards and alerts the right people.",
  },
  {
    number: 24,
    title: "Ad Click Counter",
    topic: "Data at scale",
    full: "Design a system that counts clicks on ads across the web, gives advertisers reports within minutes and gets their bills right.",
  },
];

/**
 * Problems about building AI agents. Each says "AI agent", which is how Hobbs and the
 * judge recognise them (see isAgentQuestion).
 */
export const AGENT_QUESTIONS: SampleQuestion[] = [
  {
    number: 25,
    title: "Customer Support Agent",
    topic: "AI agents",
    full: "Design an AI agent for an online shop that handles customer requests from start to finish, such as refunds, address changes and late deliveries, and brings in a person when it should.",
  },
  {
    number: 26,
    title: "Coding Agent",
    topic: "AI agents",
    full: "Design an AI coding agent that picks up bug reports from a company's issue tracker and turns them into tested code changes, ready for a developer to review.",
  },
  {
    number: 27,
    title: "Research Agent",
    topic: "AI agents",
    full: "Design an AI agent that takes an open question, such as whether to enter a new market, searches the web and a company's own documents, and writes a report people can rely on.",
  },
  {
    number: 28,
    title: "Inbox Agent",
    topic: "AI agents",
    full: "Design an AI agent that looks after a busy person's email and calendar: sorting what comes in, drafting replies, booking meetings and following up.",
  },
  {
    number: 29,
    title: "On-Call Agent",
    topic: "AI agents",
    full: "Design an AI agent that responds to production alerts at a large company: it finds the likely cause from logs, metrics and recent changes, and helps get the service back.",
  },
  {
    number: 30,
    title: "Data Analyst Agent",
    topic: "AI agents",
    full: "Design an AI agent that lets anyone in a company ask questions about its data in plain English and get answers they can make decisions on.",
  },
  {
    number: 31,
    title: "Phone Booking Agent",
    topic: "AI agents",
    full: "Design an AI agent that answers the phones for a chain of clinics, and books, moves and cancels appointments in a natural conversation.",
  },
  {
    number: 32,
    title: "Agent Platform",
    topic: "AI agents",
    full: "Design a platform that lets every team in a large company build, launch and run its own AI agents, which work with the company's internal systems.",
  },
];

export const QUESTIONS = [...SAMPLE_QUESTIONS, ...AGENT_QUESTIONS].sort((a, b) => a.number - b.number);

/** The problems with every one of these words in them. A number on its own finds that problem. */
export function findQuestions(search: string): SampleQuestion[] {
  const words = search.toLowerCase().replace(/#/g, " ").split(/\s+/).filter(Boolean);
  const numbered = QUESTIONS.filter((q) => words.length === 1 && String(q.number) === words[0]);
  if (numbered.length) return numbered;
  return QUESTIONS.filter((q) => {
    const text = `${q.title} ${q.topic} ${q.full}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** A question picked on the Problems page, applied when the editor opens. */
let pending: SampleQuestion | null = null;

export function setPendingQuestion(question: SampleQuestion | null): void {
  pending = question;
}

export function takePendingQuestion(): SampleQuestion | null {
  const q = pending;
  pending = null;
  return q;
}
