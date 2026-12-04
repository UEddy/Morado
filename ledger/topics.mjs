// The forecast record's HCS topics, oldest first. A forecast and everything about it (the persona answers, the
// forecast, its score and the agent's decision) live on one topic; a new forecast goes to the topic in force at
// its window's start. The first topic's submit key is the agent's alone and it has no admin key, so persona
// accounts could never sign there; the second topic's submit key is 1 of the agent and the 32 personas.
// Written by scripts/personas/setup.mjs; not secret.
import { readRecord } from "./messages.mjs";

export const NETWORK = "testnet";
export const TOPICS = [
  { id: "0.0.11726504", from: 0 },
  // From the 2026-12-05 06:00 UTC window (the 00:00 window was sealed on the first topic at 19:49 UTC Dec 4,
  // before this topic existed). Submit key 1 of 33 (the agent and the 32 personas), no admin key.
  { id: "0.0.11734017", from: 1796450400, personas: true },
];

// The topic for a forecast whose window starts at `start` (Unix seconds), or in force at that time.
export const topicFor = (start) => [...TOPICS].reverse().find((t) => start >= t.from).id;
export const currentTopic = () => TOPICS.at(-1).id;

// Every topic's messages, each tagged with its topic, in consensus order.
export async function readAll(mirror) {
  const parts = await Promise.all(TOPICS.map(async (t) => (await readRecord(mirror, t.id)).map((m) => ({ ...m, topic: t.id }))));
  return parts.flat().sort((a, b) => (a.consensusTimestamp < b.consensusTimestamp ? -1 : a.consensusTimestamp > b.consensusTimestamp ? 1 : 0));
}

// Joins within a topic: sequence numbers restart on each topic.
export const key = (topic, seq) => `${topic}:${Number(seq)}`;
