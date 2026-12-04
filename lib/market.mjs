// What a market actually did over a window, from the pool's own swaps (plan 5.3). No network.
export const WINDOW_HOURS = 6;
const STEP = 300; // realized volatility from 5-minute log returns

// rows: swaps sorted or not; start/end in unix seconds. `before` is the last swap price before `start`.
export function windowOutcome(rows, start, end) {
  const inWin = rows.filter((r) => r.ts >= start && r.ts < end).sort((a, b) => a.ts - b.ts);
  const prior = rows.filter((r) => r.ts < start).reduce((a, r) => (!a || r.ts > a.ts ? r : a), null);
  let buy = 0, sell = 0;
  for (const r of inWin) r.side === "buy" ? (buy += r.usdc) : (sell += r.usdc);
  // last price at each 5-minute step, carried forward
  const steps = Math.round((end - start) / STEP);
  const prices = [];
  let j = 0;
  let last = prior?.price ?? inWin[0]?.price ?? null;
  for (let s = 0; s <= steps; s++) {
    const t = start + s * STEP;
    while (j < inWin.length && inWin[j].ts <= t) last = inWin[j++].price;
    prices.push(last);
  }
  const rets = [];
  for (let s = 1; s < prices.length; s++) if (prices[s] && prices[s - 1]) rets.push(Math.log(prices[s] / prices[s - 1]));
  const mean = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(rets.length - 1, 1);
  return {
    swaps: inWin.length,
    buyUsd: buy,
    sellUsd: sell,
    netFlowUsd: buy - sell,
    volumeUsd: buy + sell,
    realizedVol: Math.sqrt(variance * rets.length), // over the whole window, not annualized
    return: prices[0] && prices.at(-1) ? prices.at(-1) / prices[0] - 1 : null,
  };
}

// Band thresholds: terciles of realized volatility over the training windows only.
export function bandThresholds(trainingVols) {
  const s = [...trainingVols].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { lowBelow: q(1 / 3), highAbove: q(2 / 3) };
}

export function band(vol, t) {
  return vol < t.lowBelow ? "low" : vol > t.highAbove ? "high" : "normal";
}

// Direction of net flow, with a neutral zone of `neutralShare` of the window's volume.
export function direction(netFlowUsd, volumeUsd, neutralShare) {
  if (!volumeUsd || Math.abs(netFlowUsd) <= neutralShare * volumeUsd) return "neutral";
  return netFlowUsd > 0 ? "buy" : "sell";
}
