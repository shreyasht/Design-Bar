// Judge replies written by hand for the sample interviews. They stand in for a
// real judge in the offline tests, until `npm run judge:check` saves real ones
// (see recorded.ts). They test everything around the AI's judgement, not the
// judgement itself.

type Claim = [note: string, proof: string | string[]];
type Area = [name: string, score: number, ...claims: Claim[]];
type StandIn = {
  overall: number;
  verdict: string;
  areas: Area[];
  wentWell: [title: string, note: string, quote: string][];
  toImprove: [title: string, note: string, proof: string | string[], how: string, say: string, read: string[]][];
  /** No points for a leadership round, whose list is written down in the app. */
  strongAnswer: { points?: string[]; status: ("covered" | "partly" | "missed")[] };
  stories?: { title: string; themes: string[]; strength: number; situation?: string; did?: string; result?: string; fix: string }[];
};

const STAND_INS: Record<string, StandIn> = {
  "strong-longest-stretch": {
    overall: 4,
    verdict: "Hire at Engineering Manager: an efficient solution reached alone, explained well and tested on the risky input.",
    areas: [
      ["Understanding the Question", 4, ["Checks what counts as a repeat with an example.", "So for 3, 8, 5, 3 the answer is three, because the second 3 ends the stretch"]],
      ["Approach & Algorithm", 4, ["Goes from the simple way to the fast one by naming what's repeated.", "I'd be checking the same songs over and over"]],
      ["Correctness", 4, ["Everything passes on the final code.", "2 of 2 examples and 5 of 5 hidden tests passed"]],
      ["Code Quality", 3, ["The key line says what it does.", "if (before != null && before >= from) from = before + 1;"]],
      ["Time & Memory Cost", 4, ["States both and where they come from.", "one pass, so linear time, and the map holds each song once, so linear memory"]],
      ["Testing & Edge Cases", 4, ["Picks the input that breaks a common mistake.", "1, 2, 2, 1 is the nasty one, because the old 1 is outside the stretch"]],
      ["Communication", 4, ["Says the plan before writing.", "I'll keep where the stretch starts, and where I last saw each song"]],
      ["Independence", 4, ["Drives the talk without hints.", "Before I run it, let me trace the case I'm worried about"]],
      ["Pacing & Time Management", 4, ["Has time to check the code.", "Before I run it, let me trace the case I'm worried about"]],
      ["Handling the Follow-up", 3, ["Keeps the shape of the solution and changes what's stored.", "I'd remember the last two places for each song instead of one"]],
    ],
    wentWell: [
      ["You named the waste", "Saying what the simple version repeats led you straight to the better one.", "I'd be checking the same songs over and over"],
      ["You tested where it hurts", "You traced the one input that breaks most solutions before running anything.", "1, 2, 2, 1 is the nasty one, because the old 1 is outside the stretch"],
    ],
    toImprove: [
      ["Name things for the reader", "A reviewer has to work out what this holds.", "Integer before = last.put(songs[i], i);", "Give the map a name that says what it maps, such as lastPlayedAt.", "I'll call it lastPlayedAt, so the check below reads like a sentence.", ["clean-code"]],
      ["Say what an empty list gives", "You never said what happens when nothing was played.", ["empty", "no songs", "nothing played"], "Go through the smallest inputs aloud: none, one, all the same.", "With no songs the loop never runs, so it returns zero, which is right.", ["testing-edge-cases"]],
      ["Cost the follow-up too", "You adapted the solution but didn't say what the new one costs.", "I'd remember the last two places for each song instead of one", "End every change with its time and memory cost.", "That's still one pass, with twice the memory.", ["complexity", "made-up-topic"]],
    ],
    strongAnswer: {
      points: ["Ask whether ids can be anything.", "Keep the start of the stretch and the last place of each song.", "Never move the start backwards.", "Linear time and memory."],
      status: ["partly", "covered", "covered", "covered"],
    },
  },
  "weak-gift-card": {
    overall: 2,
    verdict: "Leans no hire at Engineering Manager: a slow approach with a bug that was never found.",
    areas: [
      ["Understanding the Question", 1, ["Starts typing at once.", "Okay, I'll just loop over everything"]],
      ["Approach & Algorithm", 2, ["Knows it's slow but doesn't look further.", "It's probably slow but it should be fine"]],
      ["Correctness", 2, ["Pairs an item with itself.", "for (int j = 0; j < prices.length; j++)"]],
      ["Code Quality", 2, ["Leaves printing in the final code.", "System.out.println(i + j);"]],
      ["Time & Memory Cost", 1, ["Never says what it costs.", ["n squared", "linear", "complexity", "big o"]]],
      ["Testing & Edge Cases", 1, ["Only presses run.", "I think that's it, let me run it"]],
      ["Debugging", 1, ["Guesses instead of reading the wrong answer.", "Weird. Maybe it's the test"]],
      ["Communication", 2, ["Says little about why.", "Okay, I'll just loop over everything"]],
      ["Independence", 2, ["Doesn't use the interviewer's question.", "What do you make of the answer it gave?"]],
      ["Pacing & Time Management", 2, ["Stops early with it unsolved.", "I'll leave it there I guess"]],
    ],
    wentWell: [["You got something running quickly", "A simple version early is a good base to improve.", "I'll just loop over everything"]],
    toImprove: [
      ["Read the failure", "The answer named the same item twice, and you blamed the test.", "Weird. Maybe it's the test", "Compare what came back with what was expected, then trace that input by hand.", "It returned position 0 twice, so my second loop must be able to pick the same item.", ["debugging"]],
      ["Say what it costs", "The cost never came up, though the list can be very long.", ["n squared", "complexity"], "Name the cost as soon as you have an approach and hold it against the limits.", "That's n squared, too slow for two hundred thousand items.", ["complexity", "hash-tables"]],
      ["Ask before you type", "You didn't check whether one item may be used twice.", "Okay, I'll just loop over everything", "Restate the question and ask one thing that would change your code.", "The two items have to be different ones, right?", ["clarify"]],
    ],
    strongAnswer: { points: ["Two different items.", "One pass with a map.", "Same price twice.", "Why the simple way is too slow."], status: ["missed", "missed", "missed", "missed"] },
  },
  "strong-url-shortener": {
    overall: 4,
    verdict: "Hire at Engineering Manager: the redirect path is treated as the product and the plan to deliver it is concrete.",
    areas: [
      ["Requirements & Scope", 4, ["Sets targets and lets them steer the design.", "my targets are 99.99 percent availability on redirects and under 50 milliseconds at the server for p99"]],
      ["Problem Navigation", 4, ["Names the crux early.", "So the crux is the read path with very uneven traffic"]],
      ["High-Level Architecture", 4, ["The read path can be followed on the diagram.", "Redirect service -> Redis cache: 1. look up"], ["Splits creation from redirects for a reason.", "redirects have to stay up even if creating links is down"]],
      ["Tradeoffs & Reasoning", 4, ["Compares three ways to make codes.", "Hashing the long URL gives collisions I'd have to check on every write"]],
      ["Deep Dives", 4, ["Explains the stampede when a hot link expires.", "The risk is the moment it expires: thousands of requests miss together"]],
      ["Scalability", 4, ["Shows the arithmetic.", "about 40 writes a second, call it 200 at peak"]],
      ["Data & API Design", 4, ["Handles retries and duplicates.", "an idempotency key, so a retry from a flaky client doesn't create two links"]],
      ["Communication", 4, ["Signposts the plan.", "I'll sketch the whole thing first, then go deep on redirects"]],
      ["Pacing & Time Management", 4, ["Leaves room for a summary.", "To sum up: the redirect path is the product"]],
      ["Reliability & Operations", 4, ["Alerts are few and tied to users.", "I'd page on two things only: redirect success rate over five minutes, and p99 latency"]],
      ["Cost & Security", 4, ["Names a specific threat.", "short links are loved by phishers"]],
      ["Ambiguity & Leadership", 4, ["Finds out who the customer is before designing.", "Who's the customer here, and what matters most to them?"]],
      ["Adapting to the Curveball", 4, ["Says what users see now, then the lasting fix.", "we'd see one to two minutes of errors for that region"]],
      ["Delivery & Org Judgment", 4, ["Each phase proves something.", "one region, create and redirect, no custom aliases, used by our own marketing team"]],
    ],
    wentWell: [
      ["You made the redirect the product", "You turned one answer about the customer into the target that drove the whole design.", "That tells me the redirect is the product"],
      ["You planned for losing Redis", "Knowing the store can take the misses is exactly the depth an EM needs.", "So Redis is there for latency, not for survival"],
    ],
    toImprove: [
      ["Put a number on the CDN cost", "You called the CDN the biggest line but never said how big, so the buy decision rests on trust.", "The CDN is the biggest line, because every redirect goes through it", "Give a rough monthly figure and compare it with your own servers.", "At ten billion redirects a month I'd expect the CDN to cost a few tens of thousands of dollars.", ["cost", "estimates"]],
      ["Say who runs an incident", "On-call came up, but not how an outage is run, which matters at this level.", ["incident", "postmortem"], "Name who leads, who talks to customers and what happens afterwards.", "The on-call engineer leads, I talk to customers, and we write it up within a week.", ["incidents"]],
      ["Check in more often", "You talked for long stretches in the middle without checking the interviewer was with you.", "Clicks go onto a queue and get counted in batches", "Pause after each main part and ask where they'd like to go next.", "Shall I go deeper here, or move on to analytics?", ["communication", "made-up-topic"]],
    ],
    strongAnswer: {
      points: ["Separate the read path from creating links.", "Make short codes without collisions or a single counter.", "Survive the loss of the cache.", "Say how click counts stay out of the redirect's way."],
      status: ["covered", "covered", "covered", "covered"],
    },
  },
  "solid-rate-limiter": {
    overall: 3,
    verdict: "Leans hire at Engineering Manager: a correct, clear design that needed prompting on risk and ownership.",
    areas: [
      ["Requirements & Scope", 3, ["Agrees the limits and the behaviour when over them.", "limit per key, different tiers, return a 429 when over the limit"]],
      ["Problem Navigation", 3, ["Goes from requirements to a full design in order.", "For estimates, 50,000 requests a second, and maybe 100,000 active keys"]],
      ["High-Level Architecture", 3, ["The check can be followed box to box.", "API gateway -> Rate limiter: check key"]],
      ["Tradeoffs & Reasoning", 3, ["Compares counting algorithms when asked.", "A sliding log is exact but stores every request"]],
      ["Deep Dives", 3, ["Fixes the race correctly.", "In Redis I can do that in a small Lua script, which runs atomically"]],
      ["Scalability", 3, ["Knows when one node runs out.", "50,000 operations a second is close to what one node can do"]],
      ["Data & API Design", 3, ["Keeps two numbers per key.", "the tokens left and the last refill time"]],
      ["Communication", 3, ["Explains why the counters are shared.", "The counters need to be shared because a client can hit any gateway server"]],
      ["Pacing & Time Management", 3, ["Reaches a wrap-up in time.", "To summarise, it's a token bucket in Redis"]],
      ["Reliability & Operations", 3, ["Decides to fail open and says why.", "blocking all customers is worse than letting too many through for a few minutes"]],
      ["Cost & Security", 2, ["Cost never comes up.", ["cost of running", "budget", "cheaper", "expensive"]]],
      ["Ambiguity & Leadership", 3, ["Needed a prompt to see the risk of failing open.", "Is there any danger in failing open?"]],
      ["Adapting to the Curveball", 3, ["Says what breaks, fixes it and names the price.", "a customer might stay blocked up to a second longer than they should"]],
      ["Delivery & Org Judgment", 3, ["A sensible staged rollout.", "I'd first run it in a log only mode"]],
    ],
    wentWell: [
      ["You caught the race", "You saw that reading and writing must happen together, and fixed it simply.", "So the read and the write have to happen together"],
      ["You rolled out safely", "Watching first and blocking later protects paying customers.", "so we see who would be blocked without blocking anyone"],
    ],
    toImprove: [
      ["Raise the risk yourself", "You chose to fail open, and the danger only came up when you were asked.", "I guess the servers could have a rough local limit as a backup", "When you pick a failure mode, name its worst case straight away and what limits it.", "Failing open leaves us exposed during an attack, so each gateway keeps a rough local limit too.", ["overload", "failures"]],
      ["Bring up cost", "Cost never came up, and at this level it should shape at least one choice.", ["cheaper", "budget", "expensive"], "Say what the extra Redis nodes cost against a managed gateway that already has rate limits.", "Before we build this, I'd price the limiter that comes with our gateway.", ["cost", "delivery"]],
      ["Be clear on ownership", "The answer on who owns it was a guess.", "Probably the platform team, they own the gateway already", "State the owner, what they're on call for and what the other teams must do.", "The platform team owns it and is on call; API teams own their limits.", ["teams"]],
      ["Say what you'd leave out", "Nothing was ruled out of scope.", ["out of scope", "leave out"], "Name one or two things you won't build and why.", "I won't build limits per endpoint in the first version.", ["requirements"]],
    ],
    strongAnswer: {
      points: ["Pick a counting algorithm and defend it.", "Make the check atomic across servers.", "Decide what happens when the counter store is down.", "Keep one hot key from hurting others.", "Limits across regions."],
      status: ["covered", "covered", "covered", "covered", "partly"],
    },
  },
  "strong-support-agent": {
    overall: 4,
    verdict: "Hire at Engineering Manager: money is guarded by code and not by the model, and each step of the rollout has a number.",
    areas: [
      ["Requirements & Scope", 4, ["Sets a target for quality and not only for speed.", "keep wrong refunds below one in a thousand"]],
      ["Problem Navigation", 4, ["Names the crux early.", "It's letting a model near money when the customer is the one writing its input"]],
      ["High-Level Architecture", 4, ["Every tool call passes one place.", "Agent runner -> Tool gateway: tool call"]],
      ["Tradeoffs & Reasoning", 4, ["Uses an agent only where it's needed.", "So a workflow where I can, an agent where I must"]],
      ["Deep Dives", 4, ["Explains the repeated refund correctly.", "It doesn't know if the money went out, so it mustn't simply try again"]],
      ["Scalability", 3, ["Shows with numbers that traffic isn't the problem.", "100,000 calls a day, so one or two a second and maybe ten at peak"]],
      ["Data & API Design", 3, ["Says what a run holds.", "a run has an id, the customer, the order, its steps and how it ended"]],
      ["Communication", 4, ["Walks through one request.", "One request, step by step. The runner is plain code"]],
      ["Pacing & Time Management", 4, ["Leaves time for a summary.", "To sum up: code does what code can"]],
      ["Reliability & Operations", 4, ["Has a plan for when the model is down.", "If the model is down, the chat says a person will answer and puts it on the queue"]],
      ["Cost & Security", 4, ["Puts the cost beside a person's.", "A person costs three or four dollars a request, so I can afford to spend on quality"]],
      ["Ambiguity & Leadership", 4, ["Asks for the goal first.", "Before I draw, what does the shop want from this"]],
      ["Adapting to the Curveball", 4, ["Separates today from the lasting fix.", "lower the approval limit to zero, so every refund goes past a person"]],
      ["Delivery & Org Judgment", 4, ["Each step has to earn the next.", "When nine in ten go out untouched, it answers order questions alone"]],
      ["Agent Loop & Tools", 4, ["Says what ends a run.", "It ends when the model replies, or after eight steps or thirty seconds"], ["Keeps what the model sees small.", "The model sees this conversation and the order, not the customer's whole history"]],
      ["Agent Safety & Evaluation", 4, ["Limits the worst case in code.", "the worst a message can do is refund that customer's own order"], ["Tests what the agent did.", "300 real requests with the right outcome written down by the support team"]],
    ],
    wentWell: [
      ["You didn't trust the model with money", "Checks in code hold even when a customer talks the model round.", "The model may well believe it, so I don't rely on the model"],
      ["You questioned the agent itself", "Knowing where plain code will do makes it cheaper and safer.", "That's one lookup and a template, so plain code does it"],
    ],
    toImprove: [
      ["Say how the test set stays honest", "300 requests is a start, but you never said how it keeps up with new kinds of requests.", "Anything we find becomes a new test", "Say who owns the test set, and how often you add recent requests.", "Support owns the test set and adds twenty fresh requests a month.", ["agent-evals"]],
      ["Go further on approval at volume", "You saw that people click yes all day, but not how you'd notice it.", "Otherwise they'll click yes all day", "Measure how often a person says no, and slip in a few known bad ones.", "If nobody ever says no, the approval step isn't doing anything.", ["agent-permissions", "made-up-topic"]],
      ["Put a number on slow answers", "You promised ten seconds, but five model calls may take longer.", "answer in under ten seconds", "Add up the time of each step and say what the customer sees meanwhile.", "Five calls at two seconds is already ten, so I'd show progress and drop one call.", ["agent-cost", "estimates"]],
    ],
    strongAnswer: {
      points: ["Check every refund outside the model.", "Treat the customer's text as untrusted.", "End runs that get nowhere and hand over.", "Never refund twice.", "Test on real requests before each change.", "Widen what it does alone step by step."],
      status: ["covered", "covered", "covered", "covered", "covered", "covered"],
    },
  },
  "shallow-research-agent": {
    overall: 2,
    verdict: "Leans no hire at Engineering Manager: sound plumbing around an agent that was never explained or checked.",
    areas: [
      ["Requirements & Scope", 3, ["Agrees traffic and speed.", "it's low traffic, it can be asynchronous"]],
      ["Problem Navigation", 2, ["Never gets to the hard part alone.", "The weakest part is probably the single database"]],
      ["High-Level Architecture", 3, ["The path of a job can be followed.", "API -> Job queue: new job"]],
      ["Tradeoffs & Reasoning", 2, ["Gives a reason for the queue only.", "I'm using a queue because the work takes minutes"]],
      ["Deep Dives", 2, ["Goes deep on the queue, the easy part.", "After three tries it goes to a dead letter queue"]],
      ["Scalability", 3, ["Shows it's small.", "500 a day is nothing for the servers"]],
      ["Data & API Design", 3, ["Gives the calls and the table.", "POST reports with the question, which returns an id"]],
      ["Communication", 3, ["Explains the flow plainly.", "The web app calls the API, which puts a job on the queue and returns at once"]],
      ["Pacing & Time Management", 3, ["Reaches a wrap-up.", "To summarise, it's a web app, a queue and an agent"]],
      ["Reliability & Operations", 3, ["Handles a crashed worker.", "the job goes back on the queue and another one picks it up"]],
      ["Cost & Security", 1, ["Gives the agent access to everything.", "a service account that can read everything"], ["No number for the cost.", "Not much, I think. The tokens are cheap"]],
      ["Ambiguity & Leadership", 2, ["Needs the interviewer to find each problem.", "Not everyone may read every company document. How does that play in here?"]],
      ["Adapting to the Curveball", 1, ["Adds a warning and leaves the design alone.", "We'd put a note on each report that AI can make mistakes"]],
      ["Delivery & Org Judgment", 2, ["A pilot, but nothing it has to prove.", "A pilot with the strategy team, 20 people, for a month"]],
      ["Agent Loop & Tools", 1, ["The agent stays a box.", "It searches, reads what it finds and writes the report"], ["Nothing ends a run but the model.", "The model decides that"]],
      ["Agent Safety & Evaluation", 1, ["Waves the risk away.", "I haven't seen that happen. We could add guardrails for it"], ["Quality rests on votes.", "Users can give a thumbs up or down"]],
    ],
    wentWell: [["You kept the plumbing simple", "A queue and one database is right for this traffic.", "One database is plenty"]],
    toImprove: [
      ["Open the agent box", "The agent is the whole problem, and you never said how it works.", "It searches, reads what it finds and writes the report", "Walk through one question: what the model sees, which tool runs, what it keeps and what ends the run.", "It gets at most fifteen searches, keeps notes with the source of each, and then writes from the notes.", ["agent-basics", "agent-context"]],
      ["Don't let it read more than the user may", "Asking a model to skip confidential documents doesn't stop anything.", "we'd tell it not to use confidential ones", "Search with the access of the person who asked, so it never sees what they can't.", "It searches as the user, so a document they can't open can't end up in their report.", ["agent-permissions", "prompt-injection"]],
      ["Check the reports, don't just warn", "An invented number got through, and your fix was a note.", "And we could use a bigger model, they invent less", "Tie each number to its source and check that it's there, and keep questions with known answers to test every change.", "Every number links to the line it came from, and one without a source doesn't go in.", ["agent-evals"]],
    ],
    strongAnswer: {
      points: ["How it plans, and when it stops searching.", "Every claim traced to a source.", "The reader's own access to documents.", "Web pages that try to steer it.", "How the quality of reports is measured."],
      status: ["missed", "missed", "missed", "missed", "partly"],
    },
  },
  "weak-news-feed": {
    overall: 2,
    verdict: "Leans no hire at Engineering Manager: components were named without saying what they do or why.",
    areas: [
      ["Requirements & Scope", 1, ["Starts drawing with no requirements.", "I'll just start drawing the main components"]],
      ["Problem Navigation", 2, ["Reaches the feed only when asked.", "Someone opens the app. Walk me through how their feed gets built"]],
      ["High-Level Architecture", 2, ["The database is never connected to anything.", "MongoDB"], ["The path stops at the server.", "Load balancer -> Server"]],
      ["Tradeoffs & Reasoning", 1, ["The reason is generic.", "Kafka is good for high throughput so we would use it for the posts and events and things"]],
      ["Deep Dives", 2, ["Can't say what's in the cache.", "Or the posts, the most recent ones"]],
      ["Scalability", 2, ["Scale without a number.", "It has to scale. We can scale the servers horizontally"]],
      ["Data & API Design", 2, ["No data model or API.", ["schema", "endpoint", "table", "primary key"]]],
      ["Communication", 2, ["Lists parts, not reasons.", "And we use MongoDB for the database, and Kafka, and a cache"]],
      ["Pacing & Time Management", 2, ["Stops at about half the planned time.", "No, I think that's it"]],
      ["Reliability & Operations", 2, ["Says there'd be a replica, but not how it takes over.", "We would have a replica of the database, so it goes to the replica"], ["Nothing on monitoring.", ["monitor", "alert", "on call"]]],
      ["Cost & Security", 1, ["Neither comes up.", ["cost", "price", "privacy", "authentication"]]],
      ["Ambiguity & Leadership", 1, ["Needed the answer handed over.", "Oh yes, you can do it when someone posts"]],
      ["Adapting to the Curveball", 2, ["Doesn't say what breaks.", "They would see an error probably"]],
      ["Delivery & Org Judgment", 1, ["An MVP with nothing in it.", "I would do an MVP first, and then add the other features after that in sprints"]],
    ],
    wentWell: [["You took the hint", "Once prompted, you picked building the feed at post time, a sound start.", "Then it's already there. I would do that one"]],
    toImprove: [
      ["Agree the requirements first", "You drew six boxes before knowing what they had to do, so nothing could be justified later.", "I'll just start drawing the main components", "Spend five minutes on features, scale and what matters most, and write them on the canvas.", "Before I draw, can we agree on users, posts a day and how fresh the feed must be?", ["requirements", "estimates"]],
      ["Decide how the feed is built", "This is the hard part of the problem, and it only came up after a hint.", "The server gets the posts of the friends from the database and then it sorts them by the time and returns them", "Compare building feeds when people post with building them when people read, with numbers.", "With 500 friends, reading at open time means 500 lookups, so I'd build most feeds in advance.", ["feeds", "caching"]],
      ["Give every box a job", "The cache, Kafka and database aren't connected on your diagram, so the main path can't be followed.", ["fan-out worker", "feed table"], "Draw one request from start to finish and label each arrow.", "When a post is made, it goes through Kafka to a worker that adds it to each follower's feed.", ["diagrams", "queues"]],
    ],
    strongAnswer: {
      points: ["Compare building feeds on write and on read.", "Handle accounts with millions of followers.", "Say what the feed store holds.", "Give rough numbers."],
      status: ["partly", "missed", "missed", "missed"],
    },
  },
  "strong-parking-lot": {
    overall: 4,
    verdict: "Meets the Engineering Manager bar: clear classes, working code, and a change that went in at one place.",
    areas: [
      ["Scope & Questions", 4, ["Asks about the rule most likely to change.", "Do the prices change, or is twenty an hour here to stay"], ["Says what stays out.", "no bookings, no payment machine, I'd leave those out"]],
      ["Classes & Responsibilities", 4, ["Gives each class one job.", "Pricing turns minutes into money. ParkingLot just connects them"]],
      ["Boundaries", 4, ["Only the spot changes whether it's taken.", "knows its size and number and whether it's taken, and only it changes that"]],
      ["Working Code", 4, ["Everything in the brief passes.", "All of them pass"]],
      ["Taking the Change", 4, ["Names the one part it touches before typing.", "Only the pricing. The stay already knows the kind of vehicle"]],
      ["Code Quality", 4, ["The fitting rule reads as a sentence.", "return size.compareTo(smallest) >= 0"]],
      ["Testing", 4, ["Runs a scenario of their own.", "a second car takes L1, then a truck should be turned away"]],
      ["Two at Once", 4, ["Points at the step that goes wrong.", "Both could find the same free spot before either of them takes it"]],
      ["Directing the AI Partner", 4, ["Finds the mistake in what came back before using it.", "Sixty one minutes has started a second hour"], ["Says what they don't hand over.", "Which class does what, I don't hand over"]],
      ["Communication", 4, ["Explains a choice and its cost.", "With one rule either place works"]],
      ["Independence", 4, ["Got to the classes without help.", "A stay is one visit, which vehicle, which spot, since when"]],
      ["Pacing & Time Management", 4, ["Had the change working with time left.", "Everything passes with the new prices"]],
    ],
    wentWell: [
      ["You saw the change coming", "Keeping the price apart made the change one small class.", "it's the rule a car park is most likely to change"],
      ["You know where your design hurts", "Naming the change it doesn't like is what a reviewer wants to hear.", "Charging by time of day. Pricing only gets a number of minutes"],
    ],
    toImprove: [
      ["Test the pricing alone", "You left it for another day, though the design makes it easy now.", "With another day I'd write tests for the pricing on its own", "Call the pricing directly from your main method with 60 and 61 minutes.", "Pricing needs no car park, so I'll try it alone first.", ["scenario-tests", "made-up-topic"]],
      ["Say what the lock costs", "One lock for everything works here, but say when it wouldn't.", "nobody will notice the wait", "Say how many cars a minute it holds up, and what you'd lock instead at an airport.", "At one car a second one lock is fine, and past that I'd lock each size.", ["two-at-once"]],
      ["Get something running sooner", "The first run came after twenty minutes.", "Now the parts behind it", "Let enter work with one size first, run it, then add the rest.", "I'll park one car first, so I have something that runs.", ["design-interview-steps"]],
    ],
    strongAnswer: {
      points: ["The price has one home.", "The fitting rule has one home.", "One owner for whether a spot is taken.", "A stay is one thing.", "The price goes by the vehicle.", "Finding and taking a spot is one step."],
      status: ["covered", "covered", "covered", "covered", "covered", "covered"],
    },
  },
  "weak-parking-lot": {
    overall: 2,
    verdict: "Below the Engineering Manager bar: the code passes its tests, but there is no design behind it.",
    areas: [
      ["Scope & Questions", 1, ["Starts without checking anything.", "Let me just start with the code"]],
      ["Classes & Responsibilities", 1, ["One class does it all.", "Just the parking lot for now, it has everything"]],
      ["Boundaries", 1, ["Three collections that have to be kept in step.", "Another map probably"], ["Names patterns that aren't in the code.", "I'd use singleton and factory and the strategy pattern"]],
      ["Working Code", 4, ["The first requirements all pass.", "Everything is green"]],
      ["Taking the Change", 2, ["Adds cases to the method that frees the spot.", "It's just the fee, I'll put some ifs in there"]],
      ["Code Quality", 2, ["Sizes and vehicles are numbers and strings.", "int from = vehicle.equals"]],
      ["Testing", 1, ["Doesn't read the failure.", "Maybe the rate is wrong"]],
      ["Two at Once", 1, ["Sees no problem.", "Nothing I think, the computer does one after the other"]],
      ["Directing the AI Partner", 1, ["Asks for the design, twice.", "Just tell me which classes a parking lot needs"], ["Leaves the rule to it when it asks.", "You decide, whatever is normal"], ["Trusts what it wrote over the failing test.", "The AI wrote that part, so it should be fine"]],
      ["Communication", 2, ["Doesn't say why.", "I don't know, if it gets too big I guess"]],
      ["Independence", 2, ["A pointed question didn't help.", "That's what it stayed. I don't see the problem"]],
      ["Pacing & Time Management", 2, ["Ran out of time on the change.", "That's it from me, most of the tests pass"]],
    ],
    wentWell: [["You built something that works", "Every test of the first brief passed on the first run.", "Everything is green"]],
    toImprove: [
      ["Name the classes before you type", "Everything went into one class, so every change lands in the same place.", "I can split it later if there's time", "Write down each thing the brief names, and one sentence on what it's in charge of.", "Before I type, I see a spot, a visit and a price, and here's what each one does.", ["responsibilities", "design-interview-steps"]],
      ["Keep what belongs together in one object", "A map for the time and one for the vehicle can drift apart.", "one for the time and one for the vehicle", "Make a small class for one visit that holds the vehicle, the spot and the time.", "One visit is one object, so I can't forget to remove half of it.", ["data-with-behaviour"]],
      ["Check what the AI gives you", "The fee it wrote charged for the free hour, and you left it in.", "The AI wrote that part, so it should be fine", "Read what it wrote and try one case by hand: 61 minutes should cost one hour.", "Let me put 61 minutes through this before I go on.", ["working-with-ai"]],
      ["Read the failing test", "The truck paid for its free hour, and the numbers said so.", "Maybe the rate is wrong", "Work the example out by hand: 130 minutes, less the free 60, is two started hours.", "A hundred and fifty is three hours, so I'm charging for the free one.", ["debugging"]],
    ],
    strongAnswer: {
      points: ["The price has one home.", "The fitting rule has one home.", "One owner for whether a spot is taken.", "A stay is one thing.", "The price goes by the vehicle.", "Finding and taking a spot is one step."],
      status: ["missed", "missed", "missed", "missed", "covered", "missed"],
    },
  },
  "strong-leadership": {
    overall: 4,
    verdict: "Hire at Engineering Manager: honest stories about people, told directly, that got more exact the deeper the interviewer went.",
    areas: [
      ["Real Stories", 4, ["Picks a story where it was hard to look.", "I'd put it down to a busy time, because I liked him and didn't want to see it"]],
      ["Your Part", 4, ["Gives the words used.", "the last three things you took on were finished by somebody else, and I need to understand what's going on"]],
      ["Judgment", 4, ["Weighs two ways to go.", "I could move him back to what he knew, which would have been easy for him, but the others already felt it was unfair"]],
      ["Care and Directness", 4, ["Goes in person, early.", "I went to see her myself the same afternoon, instead of letting her read it in the plan"]],
      ["Results", 4, ["Gives numbers.", "our open pull requests went from about eleven days to three"]],
      ["Holding Up", 4, ["Brings up the weak spot unasked.", "It was in my own notes. I read them afterwards."]],
      ["Learning", 4, ["Shows it with a later time.", "I did that with the next two people I moved"]],
      ["Telling It", 4, ["Says what the story is about first.", "This is about an engineer who had been one of my best for two years and then stopped finishing things"]],
    ],
    wentWell: [
      ["You told him in the first minute", "He knew what the talk was about at once, and had room to explain.", "Then I stopped talking"],
      ["You owned the bad promotion", "You said whose fault it was, to her and here.", "this is on me, I gave you a job I needed done and called it a promotion"],
    ],
    toImprove: [
      ["Say why the first way was wrong for him", "You chose between two ways, but his view of it is missing.", "I kept him on it, because he'd have hit the same wall again a year later", "Say what the person wanted, too. Interviewers listen for whether they were asked.", "I asked which of the two he'd choose, and he said [what he said].", ["low-performers"]],
      ["Put a cost on what you dropped", "The vouchers cost customer service more than you planned, but not how much.", "They let me know", "Add the number, even a rough one, so the listener can weigh your call.", "It cost customer service about [hours] in December.", ["saying-no"]],
      ["Say what the team saw", "We don't hear how you told the others about the promotion that failed.", ["told the team", "told everyone"], "After a story about one person, add one sentence about the rest of the team.", "I told the team that [what you told them].", ["telling-a-story"]],
    ],
    strongAnswer: { status: ["covered", "covered", "covered", "covered", "covered", "covered", "covered", "covered"] },
    stories: [
      {
        title: "The engineer who stopped finishing things",
        themes: ["low-performer", "growing-people"],
        strength: 4,
        situation: "This is about an engineer who had been one of my best for two years and then stopped finishing things.",
        did: "We agreed on two things in writing: one small payment change finished every week for six weeks",
        result: "He finished five of the six. By August he was the one reviewing payment changes",
        fix: "Add what he wanted when you chose between the two ways.",
      },
      {
        title: "The vouchers that had to wait",
        themes: ["saying-no", "not-a-theme"],
        strength: 4,
        situation: "Five weeks and work for about nine.",
        did: "I went to see her myself the same afternoon",
        result: "we doubled the revenue of the whole company that winter", // never said
        fix: "Say what it cost customer service.",
      },
    ],
  },
  "weak-leadership": {
    overall: 2,
    verdict: "Leans no hire at Engineering Manager: one story, told in general terms, with no part of their own in it.",
    areas: [
      ["Real Stories", 1, ["Starts with opinions.", "generally I think conflict is healthy in a team"]],
      ["Your Part", 1, ["Asked for it, and it's still the team.", "We discussed it as a team. I was driving the alignment basically"]],
      ["Judgment", 1, ["No reasons.", "I would usually bring both sides together and find a win-win"]],
      ["Care and Directness", 1, ["Blames the one who isn't there.", "The backend guy was just stubborn, he was like that with everybody"]],
      ["Results", 1, ["Nothing behind it.", "Everybody was happy with the solution and the project was a success"]],
      ["Holding Up", 1, ["Can't give the words.", "I don't remember exactly"]],
      ["Learning", 1, ["A strength dressed up as a mistake.", "I'm a bit of a perfectionist, so I care too much sometimes"]],
      ["Telling It", 2, ["Has to be steered back.", "generally I think conflict is healthy in a team"]],
    ],
    wentWell: [["You kept your answers short", "The interviewer had room to ask.", "There were no more complaints"]],
    toImprove: [
      ["Say what you did", "You were asked twice, and it stayed with the team.", "We discussed it as a team. I was driving the alignment basically", "Interviewers want to know what would have been different without you. Start sentences with I and a verb: I asked, I told, I decided.", "I sat down with [who] and asked [what].", ["telling-a-story"]],
      ["Tell the other side fairly", "Calling him stubborn tells us about you, not about him.", "The backend guy was just stubborn, he was like that with everybody", "Say what he wanted and why it made sense to him.", "He wanted [what], because [his reason].", ["conflict"]],
      ["End with something people could see", "A success without a sign of it can't be believed.", "Everybody was happy with the solution and the project was a success", "Name one thing that changed: a number, a date, or what the two did together afterwards.", "After that the two of them [what they did].", ["preparing-stories"]],
    ],
    strongAnswer: { status: ["missed", "missed", "missed", "missed", "missed", "missed", "missed", "missed"] },
    stories: [
      {
        title: "Backend and frontend disagree on the API",
        themes: ["conflict"],
        strength: 1,
        situation: "backend and frontend had different opinions on the API",
        result: "They worked it out. Everybody was happy with the solution",
        fix: "Say what you did yourself, in one sentence that starts with I.",
      },
    ],
  },
};

const proof = (p: string | string[]) => (typeof p === "string" ? { line: "L1", quote: p } : { missing: p });
const clamp = (n: number) => Math.min(5, Math.max(1, n));

/**
 * What a judge might answer: first the list of what a strong answer covers (not in a
 * leadership round), then three runs. The second run is one point off everywhere. The third is wildly off, and every
 * quote in it is made up.
 */
export function standInReplies(id: string): string[] {
  const s = STAND_INS[id];
  const wild = s.overall >= 3 ? 1 : 5;
  const off = s.overall >= 3 ? 1 : -1;
  const reply = (shift: number) => ({
    dimensions: s.areas.map(([name, score, ...claims]) => ({
      name,
      score: clamp(score + shift),
      // The line number is wrong on purpose: the quote decides.
      observations: claims.map(([note, p]) => ({ note, ...proof(p) })),
    })),
    strongAnswer: s.strongAnswer.status.map((status, i) => ({ point: i + 1, status, line: "L3" })),
    overallScore: clamp(s.overall + shift),
    levelVerdict: s.verdict,
    wentWell: s.wentWell.map(([title, note, quote]) => ({ title, note, line: "L2", quote })),
    toImprove: s.toImprove.map(([title, note, p, how, say, read]) => ({ title, note, ...proof(p), how, say, read })),
    ...(s.stories && {
      stories: s.stories.map(({ situation, did, result, ...rest }) => ({
        ...rest,
        ...(situation && { situation: { line: "L2", quote: situation } }),
        ...(did && { did: { line: "L2", quote: did } }),
        ...(result && { result: { line: "L2", quote: result } }),
      })),
    }),
  });
  const madeUp = { ...reply(0), overallScore: wild, levelVerdict: "Made up." };
  madeUp.dimensions = madeUp.dimensions.map((d) => ({
    ...d,
    score: wild,
    observations: [{ note: "Invented.", line: "L4", quote: "we would use quantum entanglement to synchronise every penguin" }],
  }));
  return [
    ...(s.strongAnswer.points ? [JSON.stringify({ points: s.strongAnswer.points })] : []),
    JSON.stringify(reply(0)),
    "```json\n" + JSON.stringify(reply(off), null, 2) + "\n```",
    `Here is my evaluation:\n${JSON.stringify(madeUp)}`,
  ];
}
