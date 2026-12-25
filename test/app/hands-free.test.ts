import { afterEach, describe, expect, it } from "vitest";
import { DELAYS, REPLY, openRoom } from "./hands-free-rig";

let room: Awaited<ReturnType<typeof openRoom>>;
afterEach(() => room.close());

const ANSWER = "I would put a queue in front of the database.";

describe("answering", () => {
  it("speaks as soon as the reply is ready, not two seconds later", async () => {
    room = await openRoom();
    const quietAt = await room.speak(ANSWER);
    const heardAt = await room.untilHeard();
    const oneAfterTheOther = 2000 + DELAYS.transcribe + DELAYS.firstSentence + DELAYS.voice;
    expect(heardAt! - quietAt).toBeLessThan(oneAfterTheOther - 1200);
    expect(room.requests.chat).toHaveLength(1);
    expect(room.messages).toEqual([`you: ${ANSWER}`, `hobbs: ${REPLY}`]);
  });

  it("never speaks before your own pause is up, even if the reply is ready", async () => {
    room = await openRoom({ conversationSilenceMs: 5000 });
    const quietAt = await room.speak(ANSWER);
    const heardAt = await room.untilHeard();
    expect(heardAt! - quietAt).toBeGreaterThanOrEqual(4950);
    expect(heardAt! - quietAt).toBeLessThan(5300);
  });

  it("doesn't show or say anything until your turn is over", async () => {
    room = await openRoom();
    await room.speak(ANSWER);
    await room.pass(1700);
    expect(room.requests.chat).toHaveLength(1);
    expect(room.messages).toEqual([]);
    expect(room.chat.chatbotState.isThinking).toBe(false);
  });
});

describe("going on after a pause", () => {
  it("drops the reply he was preparing and answers the whole thing", async () => {
    room = await openRoom();
    await room.speak(ANSWER);
    await room.pass(1500);
    await room.speak("Then I'd shard it by user.");
    await room.untilHeard();
    expect(room.sounds).toHaveLength(1);
    expect(room.requests.chat.map((r) => r.aborted)).toEqual([true, false]);
    expect(room.requests.chat[1].words).toBe(`${ANSWER} Then I'd shard it by user.`);
    await room.pass(500);
    expect(room.messages[0]).toBe(`you: ${ANSWER} Then I'd shard it by user.`);
  });

  it("takes the answer back when you go on while he's thinking", async () => {
    room = await openRoom();
    await room.speak(ANSWER);
    await room.pass(2400); // his turn now, but nothing heard yet
    expect(room.messages).toEqual([`you: ${ANSWER}`]);
    await room.speak("Actually, one more thing, I'd shard it.");
    await room.untilHeard();
    expect(room.requests.chat[1].words).toBe(`${ANSWER} Actually, one more thing, I'd shard it.`);
    expect(room.requests.chat[1].history).toEqual([]);
    await room.pass(8000);
    expect(room.messages).toEqual([`you: ${ANSWER} Actually, one more thing, I'd shard it.`, `hobbs: ${REPLY}`]);
    expect(room.log.map((e) => e.action)).toEqual(["candidate_question", "interviewer_response"]);
  });

  it("keeps the prepared reply through a cough", async () => {
    room = await openRoom();
    const quietAt = await room.speak(ANSWER);
    await room.pass(1300);
    await room.speak("", 400);
    const heardAt = await room.untilHeard();
    expect(room.requests.chat).toHaveLength(1);
    expect(heardAt! - quietAt).toBeLessThan(4000);
  });

  it("waits longer after 'and' or 'um'", async () => {
    room = await openRoom();
    const quietAt = await room.speak("I would put a queue in front and");
    const heardAt = await room.untilHeard();
    expect(heardAt! - quietAt).toBeGreaterThanOrEqual(5950);
  });

  it("stops preparing replies early when you keep going on", async () => {
    room = await openRoom();
    for (let i = 1; i <= 9; i++) {
      await room.speak(`Point number ${i}.`);
      await room.pass(1700);
    }
    await room.untilHeard();
    expect(room.sounds).toHaveLength(1);
    expect(room.requests.chat.length).toBeLessThanOrEqual(5);
    await room.pass(500);
    expect(room.messages[0]).toBe(`you: ${Array.from({ length: 9 }, (_, i) => `Point number ${i + 1}.`).join(" ")}`);
  });

  it("gives time to think without asking the AI", async () => {
    room = await openRoom();
    await room.speak("Let me think.");
    await room.pass(6000);
    expect(room.requests.chat).toHaveLength(0);
    expect(room.messages[1]).toMatch(/take your time/i);
  });
});

describe("talking over him", () => {
  const untilTalking = async (settings = {}) => {
    room = await openRoom(settings);
    await room.speak(ANSWER);
    await room.untilHeard();
    await room.pass(2500);
    expect(room.audible).toBe(true);
  };

  it("stops his voice within a quarter of a second and hears you out", async () => {
    await untilTalking();
    const from = room.now();
    await room.speak("Wait, the writes are idempotent.", 1800);
    expect(room.sounds[room.sounds.length - 1].to - from).toBeLessThanOrEqual(250);
    await room.pass(1000);
    // Only what you heard counts as said, in the chat and on the recording.
    const said = room.messages[1];
    expect(said).toMatch(/^hobbs: Okay, that makes sense to me\..* —$/);
    expect(said.length).toBeLessThan(REPLY.length);
    expect(room.log.filter((e) => e.action === "interviewer_response").map((e) => `hobbs: ${e.text}`)).toEqual([said]);
    await room.untilHeard();
    expect(room.requests.chat[1].words).toBe("Wait, the writes are idempotent.");
    expect(room.requests.chat[1].history).toEqual([ANSWER, said.slice("hobbs: ".length)]);
  });

  it.each([
    ["a cough", ""],
    ["a listening sound", "Mm-hmm."],
    ["his own echo", "that makes sense to me"],
  ])("goes on where he stopped after %s", async (_what, text) => {
    await untilTalking();
    await room.speak(text, 500);
    expect(room.audible).toBe(false);
    await room.pass(1200);
    expect(room.audible).toBe(true);
    await room.pass(9000);
    expect(room.messages).toEqual([`you: ${ANSWER}`, `hobbs: ${REPLY}`]);
    expect(room.requests.chat).toHaveLength(1);
  });

  it("isn't stopped by a click", async () => {
    await untilTalking();
    const sounds = room.sounds.length;
    await room.speak("", 90);
    await room.pass(300);
    expect(room.audible).toBe(true);
    expect(room.sounds).toHaveLength(sounds);
  });

  it("counts a word on his last moment as the answer", async () => {
    await untilTalking();
    const endsAt = room.sounds[0].from + (REPLY.length / 15) * 1000;
    await room.pass(endsAt - 700 - room.now());
    expect(room.audible).toBe(true);
    await room.speak("Yeah.", 400);
    await room.pass(1500);
    expect(room.requests.chat[1]?.words).toBe("Yeah.");
  });

  it("goes on by himself when you mute halfway", async () => {
    await untilTalking();
    const talking = room.speak("Well,", 300);
    await talking;
    room.chat.toggleConversationMute();
    await room.pass(300);
    expect(room.audible).toBe(true);
  });

  it("talks on when that's turned off", async () => {
    await untilTalking({ conversationBargeIn: false });
    await room.speak("Wait, stop.", 1000);
    expect(room.audible).toBe(true);
    await room.pass(10_000);
    // You can still go on while he's thinking.
    await room.speak("One.");
    await room.pass(2400);
    await room.speak("And two.");
    await room.untilHeard();
    expect(room.requests.chat[room.requests.chat.length - 1].words).toBe("One. And two.");
  });
});

describe("things he says on his own", () => {
  it("wait until you've finished and he has replied", async () => {
    room = await openRoom();
    await room.speak(ANSWER);
    room.chat.addInterviewerMessage("Here's a twist. A region just went down.", "interviewer_curveball");
    await room.speak("Then I'd shard it by user.");
    await room.pass(3000);
    expect(room.messages.join()).not.toContain("twist");
    await room.pass(14_000);
    expect(room.messages).toEqual([
      `you: ${ANSWER} Then I'd shard it by user.`,
      `hobbs: ${REPLY}`,
      "hobbs: Here's a twist. A region just went down.",
    ]);
  });
});

describe("the interview", () => {
  const WELCOME = "Hi, I'm Hobbs. Welcome to your interview. Here's the problem. Design a URL shortener.";

  it("starts with Hobbs talking, and then he listens", async () => {
    room = await openRoom({}, { welcome: WELCOME });
    await room.untilHeard();
    expect(room.messages).toEqual([`hobbs: ${WELCOME}`]);
    expect(room.log).toMatchObject([{ action: "interviewer_response", text: WELCOME }]);
    expect(room.chat.chatbotState.conversationOn).toBe(true);
    await room.pass(8000);
    await room.speak("How many links a day?");
    await room.untilHeard();
    expect(room.messages).toEqual([`hobbs: ${WELCOME}`, "you: How many links a day?", `hobbs: ${REPLY}`]);
  });

  it("leaves you time to read: he doesn't ask again after the welcome", async () => {
    room = await openRoom({}, { welcome: WELCOME });
    await room.pass(60_000);
    expect(room.requests.chat).toHaveLength(0);
  });

  it("still starts when the microphone is blocked, and opens the chat to type in", async () => {
    room = await openRoom({}, { welcome: WELCOME, micBlocked: true });
    expect(await room.untilHeard()).toBeDefined();
    expect(room.chat.chatbotState).toMatchObject({ isOpen: true, error: expect.stringContaining("blocked") });
    expect(room.chat.chatbotState.conversationOn).toBeFalsy();
  });

  it("shows the welcome when spoken replies are off", async () => {
    room = await openRoom({ speakReplies: false }, { welcome: WELCOME });
    await room.pass(3000);
    expect(room.sounds).toHaveLength(0);
    expect(room.messages).toEqual([`hobbs: ${WELCOME}`]);
    expect(room.chat.chatbotState.conversationOn).toBe(true);
  });

  it("stops him mid-word when it's paused, and he goes on from there", async () => {
    room = await openRoom({}, { welcome: WELCOME });
    await room.untilHeard();
    await room.pass(1000);
    await room.pause(true);
    await room.pass(200);
    expect(room.audible).toBe(false);
    expect(room.chat.chatbotState.conversationPhase).toBe("paused");
    const before = room.sounds.length;
    await room.speak("This isn't for him.");
    await room.pass(30_000);
    expect(room.sounds).toHaveLength(before);
    expect(room.requests.transcribe + room.requests.chat.length).toBe(0);
    await room.pause(false);
    await room.pass(100);
    expect(room.audible).toBe(true);
    const spokenFor = room.sounds.reduce((all, s) => all + s.to - s.from, 0);
    expect(spokenFor).toBeLessThan(2000);
  });

  it("holds a reply that was on its way when it was paused", async () => {
    room = await openRoom();
    await room.speak(ANSWER);
    await room.pass(2100);
    await room.pause(true);
    await room.pass(10_000);
    expect(room.sounds).toHaveLength(0);
    await room.pause(false);
    await room.pass(500);
    expect(room.sounds).toHaveLength(1);
  });

  it("silences him when it ends, whatever was still on its way", async () => {
    room = await openRoom({}, { welcome: WELCOME });
    await room.pass(8000);
    await room.speak(ANSWER);
    await room.pass(2100);
    room.chat.endInterview();
    const before = room.sounds.length;
    room.chat.addInterviewerMessage("One more thing.", "interviewer_nudge");
    await room.chat.handleSend("Are you there?", "text");
    await room.pass(30_000);
    expect(room.sounds).toHaveLength(before);
    expect(room.chat.chatbotState.conversationOn).toBe(false);
    expect(room.messages).toEqual([`hobbs: ${WELCOME}`, `you: ${ANSWER}`]);
  });
});
