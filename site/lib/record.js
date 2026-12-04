// Reads the forecast record live from the Hedera mirror node. Nothing is cached beyond 60 seconds.
import { readRecord } from "../../ledger/messages.mjs";

export const TOPIC_ID = "0.0.11726504";
export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const hashscanTopic = (seq) => `https://hashscan.io/testnet/topic/${TOPIC_ID}${seq ? `/message/${seq}` : ""}`;
export const hashscanTx = (id) => `https://hashscan.io/testnet/transaction/${id}`;
export const mirrorMessage = (seq) => `${MIRROR}/api/v1/topics/${TOPIC_ID}/messages/${seq}`;
const secs = (ts) => Number(String(ts).split(".")[0]);

// For each market: the latest forecast, its answers message, and the latest score (if any).
export async function latest() {
  try {
    const record = await readRecord(MIRROR, TOPIC_ID);
    const out = {};
    for (const market of ["eth", "hbar"]) {
      const forecasts = record.filter((m) => m.type === "forecast" && m.market === market);
      const forecast = forecasts.at(-1) ?? null;
      const answers = forecast ? record.find((m) => Number(m.seq) === forecast.answersSeq && m.type === "answers") ?? null : null;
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
    const record = await readRecord(MIRROR, TOPIC_ID);
    const scores = new Map(record.filter((m) => m.type === "score").map((m) => [m.forecast, m]));
    const agent = record.filter((m) => m.type === "agent");
    const decisions = new Map(agent.map((m) => [m.forecast, m]));
    const forecasts = record
      .filter((m) => m.type === "forecast")
      .map((f) => {
        const seq = Number(f.seq), sealed = secs(f.consensusTimestamp);
        const s = scores.get(seq) ?? null;
        return { ...f, seq, sealed, lead: f.start - sealed, score: s ? { ...s, seq: Number(s.seq), at: secs(s.consensusTimestamp) } : null, decision: decisions.get(seq) ?? null };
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
    return { ok: true, readAt: Date.now(), forecasts, agent: agent.map((a) => ({ ...a, seq: Number(a.seq), at: secs(a.consensusTimestamp) })), tally, lastMessage: last ? { seq: Number(last.seq), at: secs(last.consensusTimestamp), type: last.type } : null };
  } catch (e) {
    return { ok: false, readAt: Date.now(), error: String(e.message ?? e) };
  }
}
