// Made-up interviews (three system design, two coding) with the scores a fair judge should give them.
// Used offline in the tests (with stand-in judge replies) and by
// `npm run judge:check`, which puts them in front of your real judge.

import type { RecordingSession } from "../../src/entities/recording";
import type { TargetLevel } from "../../src/entities/settings/model/types";
import { PROBLEMS } from "../../src/features/coding/model/problems";
import { problemText, toRecord } from "../../src/features/coding/lib/sessions";
import { InterviewBuilder } from "./builder";

export type Sample = {
  id: string;
  level: TargetLevel;
  session: RecordingSession;
  /** Lowest and highest fair overall score. */
  overall: [number, number];
  /** Fair range for the areas where this interview is clear-cut. */
  areas: Record<string, [number, number]>;
};

const strong: Sample = {
  id: "strong-url-shortener",
  level: "em",
  overall: [4, 5],
  areas: {
    "Requirements & Scope": [4, 5],
    "High-Level Architecture": [3, 5],
    "Tradeoffs & Reasoning": [4, 5],
    "Delivery & Org Judgment": [4, 5],
    "Reliability & Operations": [3, 5],
  },
  session: new InterviewBuilder({
    id: "sample-strong",
    title: "URL Shortener",
    question:
      "Design a URL shortener similar to Bitly that turns long links into short ones and redirects people quickly, even under heavy read traffic.",
    minutes: 43,
  })
    .say("0:20", "Before I draw anything I want to pin down what we're building. The core is two things: create a short link, and redirect anyone who opens it. Are custom aliases and click analytics in scope?")
    .asks("0:48", "Custom aliases, yes. Analytics can be basic, just click counts.")
    .say("1:05", "Good. Then I'd leave out user teams, link editing and a full analytics dashboard for now, because none of them change the core path. Who's the customer here, and what matters most to them?")
    .asks("1:32", "Marketing teams at large companies. A broken or slow link in a live campaign is what they complain about.")
    .say("1:50", "That tells me the redirect is the product. So my targets are 99.99 percent availability on redirects and under 50 milliseconds at the server for p99. Creating a link can be slower and a little less available, say 99.9 percent. What scale should I plan for?")
    .asks("2:25", "Around 100 million new links a month, and about a hundred reads for every write.")
    .note("2:40", "reqs", "Create + redirect. Redirect 99.99%, p99 50 ms. Out: teams, editing, dashboards", 0, -300)
    .say("5:10", "Let me do rough numbers. A hundred million a month is about 40 writes a second, call it 200 at peak. A hundred to one gives 4,000 redirects a second on average, maybe 20,000 at peak in a big campaign. At 500 bytes a link, that's 50 gigabytes a month, so roughly 3 terabytes over five years. The data is small. It's the read peak and the hot links that will hurt us.")
    .note("6:20", "math", "200 w/s peak, 20k r/s peak, 3 TB in 5 years", 0, -240)
    .say("7:30", "So the crux is the read path with very uneven traffic, one campaign link can be half the load. I'll spend most of our time there. I'll sketch the whole thing first, then go deep on redirects.")
    .box("8:10", "client", "Browser", 0, 0)
    .box("8:30", "edge", "CDN edge", 300, 0)
    .box("8:50", "redirect", "Redirect service", 600, 0)
    .box("9:10", "cache", "Redis cache", 900, -120)
    .box("9:30", "store", "Links store (key-value)", 900, 120)
    .arrow("9:40", "client", "edge", "GET /abc123")
    .arrow("9:45", "edge", "redirect", "miss")
    .arrow("9:50", "redirect", "cache", "1. look up")
    .arrow("9:55", "redirect", "store", "2. on cache miss")
    .say("10:10", "Reading left to right: the browser asks for a short code, the CDN edge answers if it has it, otherwise the redirect service looks in Redis, and only on a miss does it go to the links store. I'm splitting this from the create path on purpose, because redirects have to stay up even if creating links is down.")
    .box("11:20", "create", "Create service", 600, 300)
    .box("11:40", "ids", "ID range allocator", 300, 300)
    .arrow("11:50", "client", "create", "POST /links")
    .arrow("11:55", "create", "ids", "lease 10k ids")
    .arrow("12:00", "create", "store", "write")
    .say("12:20", "For creating codes I considered three options. Hashing the long URL gives collisions I'd have to check on every write. Random codes have the same problem as the space fills. A counter is simple but a single counter is a point of failure. So each create server leases a range of ten thousand ids and encodes them in base 62. If a server dies we lose at most ten thousand ids, which is nothing in a space of 3.5 trillion for seven characters.")
    .asks("13:30", "People could guess the next code. Does that bother you?")
    .say("13:45", "Yes, for private campaign links it does. I'd shuffle the id with a fixed reversible scramble before encoding, so codes don't look sequential. It costs a few microseconds and we keep the no-collision property. It isn't security, so anything sensitive still needs sign-in on the target page.")
    .say("15:30", "On data: the main table is keyed by short code, with the long URL, owner, created time, expiry and a status flag. I only ever read by code, so a key-value store fits and I don't need joins. Custom aliases go in the same table with a conditional write, so if two people want the same alias, one gets a clear 409 error.")
    .say("17:00", "The API is small. POST links takes the long URL, an optional alias and an idempotency key, so a retry from a flaky client doesn't create two links. GET on the code returns a 302 and not a 301, because browsers cache a 301 forever and we'd lose click counts and the ability to switch off a bad link.")
    .asks("18:40", "Okay. Go deep on the redirect path under load.")
    .say("19:00", "A hot link is easy for caching because it's one tiny key. The edge holds it for 60 seconds, so 20,000 requests a second become a few per edge location per minute. The risk is the moment it expires: thousands of requests miss together. I'd let one request per server refresh it while the others get the old value, which is safe because links almost never change.")
    .say("21:10", "If Redis is down altogether, the store has to take the misses. With the edge absorbing about 90 percent, that's 2,000 reads a second, which the store can do. So Redis is there for latency, not for survival, and I'd test that by switching it off in staging every month.")
    .curveball("22:30", "Here's a twist. One of your regions just went down completely, in the middle of a customer's product launch. What happens to their links right now?")
    .say("22:50", "Right now, links that are cached at the edge keep working for up to a minute. After that, requests to the dead region fail until DNS health checks move them, which takes about a minute too. So we'd see one to two minutes of errors for that region, and that eats almost half of our monthly 4 minute budget.")
    .box("23:50", "region-b", "Redirect + read replica (region B)", 600, -300)
    .arrow("24:00", "edge", "region-b", "failover")
    .arrow("24:10", "store", "region-b", "async copy")
    .say("24:30", "To fix it for good, I'd run redirects in two regions with the links table copied to both, and let the edge try the second region when the first one fails, so nobody waits for DNS. The copy lags by a second or so. A link created in that second could give a not-found, so on a miss region B asks the home region before it answers. The cost is about double the redirect servers, which is small, and I would not do two-region writes yet.")
    .asks("26:20", "Why not writes in both?")
    .say("26:35", "Because creating links has a 99.9 target, and active-active writes bring conflicts on custom aliases. That's weeks of work for a problem our customers aren't complaining about. I'd revisit it if a big customer needs creation during an outage.")
    .box("28:00", "queue", "Click events queue", 900, 300)
    .box("28:20", "counts", "Click counter job", 1200, 300)
    .arrow("28:30", "redirect", "queue", "click")
    .arrow("28:35", "queue", "counts")
    .say("28:50", "Clicks go onto a queue and get counted in batches. If that part falls over, redirects don't notice. Counts can be a minute late, and I'd tell customers that.")
    .say("30:40", "Operations. I'd page on two things only: redirect success rate over five minutes, and p99 latency, measured from outside our network. The redirect team is on call for it. Deploys go to one percent of traffic in one region first, and roll back automatically if errors go over a tenth of a percent.")
    .say("32:30", "On abuse: short links are loved by phishers. I'd check new URLs against a safe browsing list when they're created, limit creation per account, and have that status flag so support can switch a link off in under a minute. The 60 second edge cache is what sets that minute.")
    .say("34:30", "Cost. The CDN is the biggest line, because every redirect goes through it. At 10 billion redirects a month it's still cheaper than running enough of our own servers in every region, so I'd buy that and not build it. Same for the key-value store: managed, until the bill is bigger than two engineers.")
    .asks("36:20", "You have a team of six. How do you deliver this?")
    .say("36:35", "In three steps. First four weeks: one region, create and redirect, no custom aliases, used by our own marketing team. That proves the redirect path and the on-call setup. Next, custom aliases, click counts and abuse checks, then open it to ten customers. Third, the second region, before we sign anyone with a 99.99 contract. Three people own the redirect path for good, two own creation and abuse, and one owns the pipeline and helps where it's needed.")
    .say("38:30", "The biggest risk is moving customers from their current provider, because old short links printed on posters have to keep working. I'd find that out in week one with two customers, before we build anything for step two. If they can't point their domain at us, the plan changes.")
    .asks("40:20", "About three minutes left. How would you sum it up?")
    .say("40:35", "To sum up: the redirect path is the product, so it's separate, cached at the edge and able to live through losing Redis or a region. Creation is simpler and allowed to be less available. The weak spot today is the one to two minutes during a region failure, and that's step three of the plan. With more time I'd look at how we'd handle links that must expire at an exact second.")
    .build(),
};

const solid: Sample = {
  id: "solid-rate-limiter",
  level: "em",
  overall: [3, 3],
  areas: {
    "High-Level Architecture": [3, 4],
    "Deep Dives": [3, 4],
    "Delivery & Org Judgment": [2, 3],
    "Cost & Security": [1, 3],
  },
  session: new InterviewBuilder({
    id: "sample-solid",
    title: "Rate Limiter",
    question: "Design a rate limiter for a public API that caps how many requests each client can make, working across many servers.",
    minutes: 40,
  })
    .say("0:30", "So we need a rate limiter for a public API. I'd like to ask a few questions. Is the limit per API key or per IP address, and do different customers get different limits?")
    .asks("0:55", "Per API key, and yes, there are free and paid tiers.")
    .say("1:10", "And roughly how much traffic are we talking about? And how exact does it have to be, is it fine to let a few extra through?")
    .asks("1:35", "About 50,000 requests a second in total. A few percent over is fine.")
    .say("1:50", "Okay, so requirements: limit per key, different tiers, return a 429 when over the limit, and it should add very little latency, let's say under 5 milliseconds. And if the limiter breaks, the API should still work.")
    .note("2:20", "reqs", "Per key limits, tiers, 429, < 5 ms, API survives limiter failure", 0, -200)
    .say("5:00", "For estimates, 50,000 requests a second, and maybe 100,000 active keys. A counter per key is tiny, maybe 100 bytes, so 10 megabytes. Memory isn't a problem. The number of operations on the counter store is the thing to watch.")
    .box("7:30", "client", "Client", 0, 0)
    .box("7:50", "gw", "API gateway", 300, 0)
    .box("8:10", "limiter", "Rate limiter", 600, 0)
    .box("8:30", "redis", "Redis (counters)", 900, 0)
    .box("8:50", "api", "API servers", 300, 250)
    .arrow("9:00", "client", "gw")
    .arrow("9:05", "gw", "limiter", "check key")
    .arrow("9:10", "limiter", "redis", "count")
    .arrow("9:15", "gw", "api", "if allowed")
    .say("9:40", "The client calls the gateway, the gateway asks the rate limiter whether this key is allowed, the limiter counts in Redis, and if it's allowed the gateway passes the request to the API servers. Otherwise it returns a 429 with a retry after header.")
    .say("11:30", "The counters need to be shared because a client can hit any gateway server, that's why I put them in Redis and not in memory on each server.")
    .asks("12:20", "Which algorithm would you use to count?")
    .say("12:35", "There are a few. A fixed window is the simplest but you can get double the limit at the edge of a window. A sliding log is exact but stores every request. I'd go with a token bucket: each key has a bucket that refills at a steady rate, and a request takes a token. It allows short bursts, which is nice for real clients, and it only needs two numbers per key, the tokens left and the last refill time.")
    .asks("14:30", "Two gateways check the same key at the same moment. What happens?")
    .say("14:45", "Right, that's a race. Both could read the same value and both allow it. So the read and the write have to happen together. In Redis I can do that in a small Lua script, which runs atomically. So each check is one round trip, about a millisecond.")
    .say("17:00", "If Redis goes down, I'd fail open, so requests are allowed, because blocking all customers is worse than letting too many through for a few minutes. We'd have an alert on that.")
    .asks("18:20", "Is there any danger in failing open?")
    .say("18:40", "Um, yes, if someone is attacking us at that moment then the API servers get everything. I guess the servers could have a rough local limit as a backup.")
    .say("20:30", "For scaling Redis, 50,000 operations a second is close to what one node can do, so I'd shard by API key across three or four nodes. Each key lives on one node so the counting stays correct.")
    .curveball("22:30", "Let's change things up. One customer just started sending ten times their normal traffic, all on one key. What breaks first?")
    .say("22:55", "All of that lands on one Redis shard because it's one key. So that shard gets hot and other customers on the same shard get slower checks. I could cache the blocked decision in the gateway for a second, so once a key is over the limit we don't ask Redis again for that second. That takes most of the load away.")
    .say("25:30", "The cost of that is that a customer might stay blocked up to a second longer than they should, which I think is fine.")
    .say("28:00", "Limits per tier would be stored in a normal database and loaded into the limiter every minute, so support can change a customer's tier without a deploy.")
    .box("28:30", "db", "Tier config DB", 600, 250)
    .arrow("28:40", "limiter", "db", "refresh every minute")
    .say("31:00", "For monitoring I'd track how many requests are blocked per tier, the limiter latency and the Redis errors.")
    .asks("33:00", "How would you roll this out to existing customers?")
    .say("33:20", "I'd first run it in a log only mode, so we see who would be blocked without blocking anyone. Then turn it on for free customers, and then for paid ones. We should email the customers who'd be affected.")
    .asks("36:00", "Who would own it after launch?")
    .say("36:15", "Probably the platform team, they own the gateway already.")
    .asks("37:30", "Let's wrap up. Anything you'd improve?")
    .say("37:45", "To summarise, it's a token bucket in Redis, sharded by key, checked from the gateway, and it fails open. With more time I'd look at multiple regions, because one Redis in one region adds latency for far away clients.")
    .build(),
};

const weak: Sample = {
  id: "weak-news-feed",
  level: "em",
  overall: [1, 2],
  areas: {
    "Requirements & Scope": [1, 2],
    "High-Level Architecture": [1, 2],
    "Tradeoffs & Reasoning": [1, 2],
    "Deep Dives": [1, 2],
    "Delivery & Org Judgment": [1, 2],
  },
  session: new InterviewBuilder({
    id: "sample-weak",
    title: "News Feed",
    question: "Design a news feed similar to Facebook's that shows each person recent posts from friends and pages they follow, ranked and fast to load.",
    minutes: 24,
  })
    .say("0:40", "Okay so a news feed. I'll just start drawing the main components.")
    .box("1:10", "app", "Mobile app", 0, 0)
    .box("1:30", "lb", "Load balancer", 300, 0)
    .box("1:50", "server", "Server", 600, 0)
    .box("2:20", "db", "MongoDB", 900, 0)
    .box("2:50", "kafka", "Kafka", 600, 300)
    .box("3:10", "cache", "Cache", 900, 300)
    .arrow("3:20", "app", "lb")
    .arrow("3:25", "lb", "server")
    .say("3:50", "So the app goes to the load balancer and then to the server. And we use MongoDB for the database, and Kafka, and a cache.")
    .asks("4:20", "How many people use it, do you want to agree on some numbers?")
    .say("4:40", "It's like Facebook, so a lot. It has to scale. We can scale the servers horizontally.")
    .asks("5:30", "What goes through Kafka?")
    .say("5:45", "The posts. Kafka is good for high throughput so we would use it for the posts and events and things.")
    .asks("6:40", "Someone opens the app. Walk me through how their feed gets built.")
    .say("7:10", "The server gets the posts of the friends from the database and then it sorts them by the time and returns them.")
    .asks("8:00", "I have 500 friends. How does that query perform?")
    .say("8:30", "Um. We have the cache so it would be fast. And MongoDB is fast for reads.")
    .asks("9:20", "What's in the cache, exactly?")
    .say("9:50", "The feed. Or the posts, the most recent ones.")
    .asks("11:00", "Let me give you a hint. Think about when the feed is put together: when someone posts, or when someone opens the app. What would each one cost?")
    .say("11:40", "Oh yes, you can do it when someone posts. Then it's already there. I would do that one.")
    .asks("12:30", "What about a page with 50 million followers?")
    .say("13:10", "Then we'd have more servers for it. It would take some time but Kafka can handle it.")
    .curveball("14:00", "Okay, let's change things up. Your database is down. What do people see when they open the app?")
    .say("14:30", "They would see an error probably. We would have a replica of the database, so it goes to the replica.")
    .asks("15:40", "How would you rank the posts?")
    .say("16:10", "With machine learning. There would be an ML service that ranks them.")
    .box("16:30", "ml", "ML service", 300, 300)
    .asks("18:00", "If this was your team's project, what would you ship first?")
    .say("18:30", "I would do an MVP first, and then add the other features after that in sprints.")
    .asks("20:30", "What would be in that first version?")
    .say("20:50", "The feed. Basically what I've drawn here.")
    .asks("22:30", "Anything you want to add before we stop?")
    .say("22:45", "No, I think that's it.")
    .build(),
};

export const SAMPLES: Sample[] = [strong, solid, weak];

const problem = (id: string) => PROBLEMS.find((p) => p.id === id)!;
const solving = (id: string) => toRecord(problem(id), { language: "java", code: "" }, true);

const FRESH = `import java.util.*;

class Solution {
    public int longestFresh(int[] songs) {
        Map<Integer, Integer> last = new HashMap<>();
        int best = 0;
        int from = 0;
        for (int i = 0; i < songs.length; i++) {
            Integer before = last.put(songs[i], i);
            if (before != null && before >= from) from = before + 1;
            best = Math.max(best, i - from + 1);
        }
        return best;
    }
}
`;

const strongCoding: Sample = {
  id: "strong-longest-stretch",
  level: "em",
  overall: [4, 5],
  areas: {
    "Understanding the Question": [3, 5],
    "Approach & Algorithm": [4, 5],
    Correctness: [4, 5],
    "Time & Memory Cost": [3, 5],
    "Testing & Edge Cases": [4, 5],
  },
  session: new InterviewBuilder({ id: "sample-strong-coding", title: "Longest Fresh Stretch", question: problemText(problem("fresh-playlist")), minutes: 38 })
    .solving(solving("fresh-playlist"))
    .asks("0:05", "Hi, I'm Jarvis. We'll work on a problem called Longest Fresh Stretch. Take a moment to read it, then tell me in your own words what it's asking.")
    .say("0:50", "Sure. I get the songs in the order they were played, and I want the longest run with no song twice. So for 3, 8, 5, 3 the answer is three, because the second 3 ends the stretch. The songs have to be next to each other, right, I can't skip any?")
    .asks("1:20", "Right, no skipping.")
    .say("1:35", "And the ids can be anything, so I can't use them as positions in an array. How long can the list get?")
    .asks("1:50", "Up to a hundred thousand.")
    .say("2:20", "The simplest way is to start at every song and walk forward until something repeats, with a set. That's n squared in the worst case, ten billion steps here, too slow. What bothers me is that I'd be checking the same songs over and over. When I hit a repeat, everything between the two is still fine.")
    .asks("3:30", "Okay. So what would you do with that?")
    .say("3:45", "Walk through once. I'll keep where the stretch starts, and where I last saw each song. When a song comes back and its last place is inside the stretch, the start jumps to just after that place. The one thing to get right is that the start never goes backwards.")
    .asks("4:50", "Sounds good. Go ahead.")
    .code("6:30", FRESH.split("\n").slice(0, 8).join("\n") + "\n        }\n        return best;\n    }\n}\n")
    .say("7:10", "The map goes from the song to the last place I saw it. Put gives me back the old place, so I can read and update in one go.")
    .code("9:40", FRESH)
    .say("10:20", "Before I run it, let me trace the case I'm worried about. 1, 2, 2, 1 is the nasty one, because the old 1 is outside the stretch. At the second 2 the start moves to position two. At the last 1 its old place is zero, which is before the start, so it stays. The answer is two. Good.")
    .run("12:00", { example: 2, hidden: 5 })
    .say("12:30", "All green. For the cost, it's one pass, so linear time, and the map holds each song once, so linear memory. If this were my team's code I'd want a test for that 1, 2, 2, 1 case, because it's the bug everyone writes.")
    .curveball("16:00", problem("fresh-playlist").followUp)
    .say("16:40", "So one repeat is fine, a third time isn't. The walk stays the same, only the reason to move the start changes. I'd remember the last two places for each song instead of one, and move the start past the older of the two when a third shows up.")
    .asks("18:30", "Makes sense. Anything you'd still check?")
    .say("19:00", "Only that a list with one song gives one. The loop handles it, best becomes one at the first step.")
    .build(),
};

const PAIRS = `import java.util.*;

class Solution {
    public int[] pickTwo(int[] prices, int card) {
        for (int i = 0; i < prices.length; i++) {
            for (int j = 0; j < prices.length; j++) {
                if (prices[i] + prices[j] == card) {
                    System.out.println(i + j);
                    return new int[] {i, j};
                }
            }
        }
        return null;
    }
}
`;

const weakCoding: Sample = {
  id: "weak-gift-card",
  level: "em",
  overall: [1, 2],
  areas: {
    "Understanding the Question": [1, 2],
    Correctness: [1, 2],
    "Time & Memory Cost": [1, 2],
    "Testing & Edge Cases": [1, 2],
  },
  session: new InterviewBuilder({ id: "sample-weak-coding", title: "Spend the Gift Card", question: problemText(problem("gift-card")), minutes: 14 })
    .solving(solving("gift-card"))
    .asks("0:05", "Hi, I'm Jarvis. We'll work on a problem called Spend the Gift Card. Take a moment to read it, then tell me in your own words what it's asking.")
    .say("0:40", "Yeah, I've seen this one. Okay, I'll just loop over everything.")
    .asks("1:00", "Before you write it, talk me through your approach.")
    .say("1:20", "Two loops and check if they add up. It's probably slow but it should be fine.")
    .code("4:30", PAIRS)
    .say("5:00", "I think that's it, let me run it.")
    .run("5:20", { example: 1, hidden: 2 }, [
      { group: "example", name: "example 2", input: "prices = [4, 9, 4], card = 8", expected: "[0, 2]", output: "[0, 0]" },
      { name: "one item is half the card", input: "prices = [10, 3, 17, 2], card = 20", expected: "[1, 2]", output: "[0, 0]" },
      { name: "200,000 items", status: "timeout", input: "prices = [0, 2, 4, …], card = 799995" },
    ])
    .say("5:50", "Weird. Maybe it's the test.")
    .asks("6:10", "What do you make of the answer it gave?")
    .say("6:40", "I don't know, it says zero zero. Let me try a different order.")
    .run("8:30", { example: 1, hidden: 2 }, [
      { group: "example", name: "example 2", input: "prices = [4, 9, 4], card = 8", expected: "[0, 2]", output: "[0, 0]" },
    ])
    .asks("9:30", "Can you walk me through what happens with 4, 9, 4?")
    .say("10:10", "It takes the four and then finds the other four. I'm not sure why it's not working.")
    .say("13:00", "I'll leave it there I guess.")
    .build(),
};

export const CODING_SAMPLES: Sample[] = [strongCoding, weakCoding];
