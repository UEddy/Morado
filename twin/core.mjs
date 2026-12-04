// The twin: market context, the persona prompt and the aggregation into a forecast (plan 5.2).
// The same code serves live forecasts and the backtest, so the backtest measures what runs live.
export const WINDOW = 6 * 3600;
const H = 3600;

// bars: 5-minute bars sorted by t (see collector/bars.mjs). Returns the last close at or before t.
export function closeAt(bars, t) {
  let lo = 0, hi = bars.length - 1, ans = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].t + 300 <= t) (ans = bars[mid].close), (lo = mid + 1);
    else hi = mid - 1;
  }
  return ans;
}

function slice(bars, from, to) {
  return bars.filter((b) => b.t >= from && b.t + 300 <= to);
}

// What the twin sees at time t: returns over 1, 6 and 24 hours, last 24h volume against its 7-day
// average, and the largest recent trades.
export function context(bars, t) {
  const c = closeAt(bars, t);
  const r = (h) => {
    const p = closeAt(bars, t - h * H);
    return p && c ? c / p - 1 : null;
  };
  const vol = (from, to) => slice(bars, from, to).reduce((s, b) => s + b.buy_usd + b.sell_usd, 0);
  const v24 = vol(t - 24 * H, t);
  const v7d = vol(t - 7 * 24 * H, t) / 7;
  const recent = slice(bars, t - 6 * H, t);
  const flow6 = recent.reduce((s, b) => s + b.buy_usd - b.sell_usd, 0);
  const largest = recent.map((b) => b.max_trade_usd).sort((a, b) => b - a).slice(0, 3);
  return {
    price: c,
    return1h: r(1),
    return6h: r(6),
    return24h: r(24),
    volume24hVs7dAvg: v7d ? v24 / v7d : null,
    netFlow6hShareOfVolume: vol(t - 6 * H, t) ? flow6 / vol(t - 6 * H, t) : null,
    largestTrades6hUsd: largest.map((x) => Math.round(x)),
  };
}

// What actually happened in [t, t + WINDOW): net flow and realized volatility of 5-minute returns.
export function outcome(bars, t) {
  const w = slice(bars, t, t + WINDOW);
  const buy = w.reduce((s, b) => s + b.buy_usd, 0);
  const sell = w.reduce((s, b) => s + b.sell_usd, 0);
  const prices = [];
  for (let s = t; s <= t + WINDOW; s += 300) prices.push(closeAt(bars, s));
  const rets = [];
  for (let i = 1; i < prices.length; i++) if (prices[i] && prices[i - 1]) rets.push(Math.log(prices[i] / prices[i - 1]));
  const m = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
  const v = rets.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(rets.length - 1, 1);
  const p0 = prices[0], p1 = prices.at(-1);
  return { buyUsd: buy, sellUsd: sell, netFlowUsd: buy - sell, volumeUsd: buy + sell, flowShare: buy + sell ? (buy - sell) / (buy + sell) : 0, realizedVol: Math.sqrt(v * rets.length), return: p0 && p1 ? p1 / p0 - 1 : null };
}

const pct = (x) => (x === null || x === undefined ? null : Number((x * 100).toFixed(2)));

export function personaCard(p) {
  const s = p.stats;
  return {
    id: p.id,
    wallets: p.wallets,
    volumeSharePct: pct(p.volumeShare),
    medianTrades60d: Number(s.medianTrades.toPrecision(3)),
    medianTradeUsd: Number(s.medianSizeUsd.toPrecision(3)),
    buyVolumePct: pct(s.buyVolumeShare),
    buyPctAfter1hDropOf1pct: pct(s.buyShareAfterDrop),
    sellPctAfter1hRiseOf1pct: pct(s.sellShareAfterRise),
    medianMinutesFromMoveToTrade: s.medianReactionMinutes === null ? null : Math.round(s.medianReactionMinutes),
    medianActiveUtcHours: s.medianActiveHours,
  };
}

function contextCard(ctx) {
  return {
    return1hPct: pct(ctx.return1h),
    return6hPct: pct(ctx.return6h),
    return24hPct: pct(ctx.return24h),
    volume24hVs7dAvg: ctx.volume24hVs7dAvg === null ? null : Number(ctx.volume24hVs7dAvg.toFixed(2)),
    netFlow6hPctOfVolume: pct(ctx.netFlow6hShareOfVolume),
    largestTrades6hUsd: ctx.largestTrades6hUsd,
    ...(ctx.scenario ? { scenario: ctx.scenario } : {}),
  };
}

// questions: [{ key, market, ctx }]; crowds: { [market]: { name, personas } }.
// withReasons adds the one-line reason (live and Ask); the backtest omits it to fit more windows per call.
export function prompt(crowds, questions, { withReasons = true } = {}) {
  const markets = [...new Set(questions.map((q) => q.market))];
  return `You are a crowd of real trader groups. Each persona card is one group of wallets, built from its actual swaps; its numbers are the group's real behaviour.
For each question below, every persona of that question's market answers how it trades over the next 6 hours given the market context: action (buy, sell or hold) and intensity from 0 (barely) to 1 (as hard as it ever trades)${withReasons ? ", with a one-line reason grounded in its numbers" : ""}. Stay true to each group's history: a group that buys after drops should buy after a drop; an inactive group should mostly hold. Answer for every persona of the question's market and no others.
${markets.map((m) => `Personas for ${m} (${crowds[m].name}): ${JSON.stringify(crowds[m].personas.map(personaCard))}`).join("\n")}
Questions: ${JSON.stringify(questions.map((q) => ({ question: q.key, market: q.market, context: contextCard(q.ctx) })))}`;
}

export function answerSchema(withReasons = true) {
  const properties = {
    question: { type: "STRING" },
    persona: { type: "STRING" },
    action: { type: "STRING", enum: ["buy", "sell", "hold"] },
    intensity: { type: "NUMBER" },
  };
  if (withReasons) properties.reason = { type: "STRING" };
  return { type: "ARRAY", items: { type: "OBJECT", properties, required: Object.keys(properties) } };
}

// Raw twin output for one question: volume-weighted pressure in [-1, 1] and the share of volume acting strongly.
export const STRONG = 0.6;
export function aggregate(personas, answers) {
  const byId = new Map(answers.map((a) => [a.persona, a]));
  let pressure = 0, strong = 0, covered = 0;
  for (const p of personas) {
    const a = byId.get(p.id);
    if (!a) continue;
    covered += p.volumeShare;
    const dir = a.action === "buy" ? 1 : a.action === "sell" ? -1 : 0;
    const k = Math.max(0, Math.min(1, a.intensity));
    pressure += dir * k * p.volumeShare;
    if (dir !== 0 && k >= STRONG) strong += p.volumeShare;
  }
  return { pressure, strongShare: strong, coverage: covered };
}

// Thresholds at the training terciles; classify into three classes.
export function terciles(values) {
  const s = values.filter((v) => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  return [s[Math.floor(s.length / 3)], s[Math.floor((2 * s.length) / 3)]];
}

// Strict bounds: a value exactly at a degenerate threshold (lo == hi) counts as neutral, not sell.
export const classifyDirection = (x, [lo, hi]) => (x < lo ? "sell" : x > hi ? "buy" : "neutral");
export const classifyBand = (x, [lo, hi]) => (x < lo ? "low" : x > hi ? "high" : "normal");
