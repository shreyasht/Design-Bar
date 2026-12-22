// Classic system design questions you can start with one click from the home page,
// next to the generated ones. Each is open-ended on purpose, like a real interview.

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
