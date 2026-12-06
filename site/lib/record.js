// Reads the forecast record live from the Hedera mirror node, across every topic in ledger/topics.mjs (each
// message carries its topic; sequence numbers restart on each topic). Nothing is cached beyond 60 seconds.
import { TOPICS, currentTopic, key, readAll, topicFor } from "../../ledger/topics.mjs";

export { TOPICS, key, topicFor };
export const TOPIC_ID = currentTopic();
export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const hashscanTopic = (topic = TOPIC_ID) => `https://hashscan.io/testnet/topic/${topic}`;
// One HCS message on HashScan. HashScan has no page per topic sequence number; it finds a message by its
// consensus timestamp as a transaction. Without a timestamp, the topic page, never a dead link.
export const hashscanMessage = (consensusTimestamp, topic = TOPIC_ID) =>
  consensusTimestamp ? `https://hashscan.io/testnet/transaction/${consensusTimestamp}` : hashscanTopic(topic);
export const hashscanTx = (id) => `https://hashscan.io/testnet/transaction/${id}`;
export const mirrorMessage = (seq, topic = TOPIC_ID) => `${MIRROR}/api/v1/topics/${topic}/messages/${seq}`;
const secs = (ts) => Number(String(ts).split(".")[0]);

// For each market: the latest forecast, its answers message, and the latest score (if any).
export async function latest() {
  try {
    const record = await readAll(MIRROR);
    const out = {};
    for (const market of ["eth", "hbar"]) {
      const forecasts = record.filter((m) => m.type === "forecast" && m.market === market);
      const forecast = forecasts.at(-1) ?? null;
      const answers = forecast ? record.find((m) => m.topic === forecast.topic && Number(m.seq) === forecast.answersSeq && m.type === "answers") ?? null : null;
      const score = record.filter((m) => m.type === "score" && m.market === market).at(-1) ?? null;
      out[market] = { forecast, answers, score, forecastCount: forecasts.length };
    }
    return { ok: true, readAt: Date.now(), markets: out };
  } catch (e) {
    return { ok: false, readAt: Date.now(), error: String(e.message ?? e) };
  }
}

// The whole record, joined: every forecast with its score (when its window has been scored) and, for HBAR,
// the agent's decision on it. Plus the live tally against the two baselines scored beside it.
export async function full() {
  try {
    const record = await readAll(MIRROR);
    // Every message's consensus timestamp by topic and sequence number, for links that only know a sequence number.
    const stamps = new Map(record.map((m) => [key(m.topic, m.seq), m.consensusTimestamp]));
    const scores = new Map(record.filter((m) => m.type === "score").map((m) => [key(m.topic, m.forecast), m]));
    const agent = record.filter((m) => m.type === "agent");
    const decisions = new Map(agent.map((m) => [key(m.topic, m.forecast), m]));
    const forecasts = record
      .filter((m) => m.type === "forecast")
      .map((f) => {
        const seq = Number(f.seq), sealed = secs(f.consensusTimestamp);
        const s = scores.get(key(f.topic, seq)) ?? null;
        return { ...f, seq, sealed, lead: f.start - sealed, answersAt: stamps.get(key(f.topic, f.answersSeq)) ?? null, score: s ? { ...s, seq: Number(s.seq), at: secs(s.consensusTimestamp) } : null, decision: decisions.get(key(f.topic, seq)) ?? null };
      })
      .reverse();
    const tally = {};
    for (const m of ["eth", "hbar"]) {
      const scored = forecasts.filter((f) => f.market === m && f.score);
      const withBase = scored.filter((f) => f.score.baselines);
      const hits = (xs, k) => xs.filter((f) => f.score[k]).length;
      const base = (name, i, k) => withBase.filter((f) => f.score.baselines[name][i] === f.score[k]).length;
      tally[m] = {
        forecasts: forecasts.filter((f) => f.market === m).length,
        scored: scored.length,
        twin: { direction: hits(scored, "directionHit"), band: hits(scored, "bandHit"), n: scored.length },
        withBaselines: withBase.length,
        persistence: { direction: base("persistence", 0, "direction"), band: base("persistence", 1, "band"), n: withBase.length },
        momentum: { direction: base("momentum", 0, "direction"), band: base("momentum", 1, "band"), n: withBase.length },
        twinOnBaselineWindows: { direction: hits(withBase, "directionHit"), band: hits(withBase, "bandHit"), n: withBase.length },
      };
    }
    const last = record.at(-1);
    return { ok: true, readAt: Date.now(), forecasts, agent: agent.map((a) => ({ ...a, seq: Number(a.seq), at: secs(a.consensusTimestamp), forecastAt: stamps.get(key(a.topic, a.forecast)) ?? null })), tally, stamps, lastMessage: last ? { seq: Number(last.seq), topic: last.topic, at: secs(last.consensusTimestamp), type: last.type } : null };
  } catch (e) {
    return { ok: false, readAt: Date.now(), error: String(e.message ?? e) };
  }
}
