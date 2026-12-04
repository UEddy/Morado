// Reads the forecast record live from the Hedera mirror node. Nothing is cached beyond 60 seconds.
import { readRecord } from "../../ledger/messages.mjs";

export const TOPIC_ID = "0.0.11726504";
export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const hashscanTopic = (seq) => `https://hashscan.io/testnet/topic/${TOPIC_ID}${seq ? `/message/${seq}` : ""}`;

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
