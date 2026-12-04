// Wallet features over the stored window (plan 5.1). Pure functions over swap rows; no network.
// A "move" is a 1-hour pool-price change of 1% or more, measured on the price just before each trade.
export const MOVE = 0.01;
export const MIN_TRADES = 3; // fewer trades: pooled into the "occasional traders" persona
const HOUR = 3600;
const REACT_WINDOW = 6 * HOUR;

// Last pool price at or before each minute, from the swaps themselves.
export function minutePrices(rows) {
  const sorted = [...rows].sort((a, b) => a.ts - b.ts);
  const t0 = Math.floor(sorted[0].ts / 60);
  const t1 = Math.floor(sorted.at(-1).ts / 60);
  const prices = new Float64Array(t1 - t0 + 1);
  let j = 0;
  let last = sorted[0].price;
  for (let m = t0; m <= t1; m++) {
    while (j < sorted.length && Math.floor(sorted[j].ts / 60) <= m) last = sorted[j++].price;
    prices[m - t0] = last;
  }
  return { t0, prices };
}

// 1-hour return ending at the minute before `ts` (so a trade's own price impact is excluded).
export function ret1hBefore(series, ts) {
  const m = Math.floor(ts / 60) - 1 - series.t0;
  if (m - 60 < 0) return null;
  return series.prices[m] / series.prices[m - 60] - 1;
}

// Start times of move episodes: minutes where |1h return| first reaches MOVE after being below it.
export function moveEvents(series) {
  const events = [];
  let inMove = false;
  for (let m = 60; m < series.prices.length; m++) {
    const r = series.prices[m] / series.prices[m - 60] - 1;
    const big = Math.abs(r) >= MOVE;
    if (big && !inMove) events.push({ ts: (series.t0 + m) * 60, dir: Math.sign(r) });
    inMove = big;
  }
  return events;
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

export function walletFeatures(rows) {
  const series = minutePrices(rows);
  const events = moveEvents(series);
  const totalVolume = rows.reduce((s, r) => s + r.usdc, 0);
  const byWallet = new Map();
  for (const r of rows) {
    if (!byWallet.has(r.wallet)) byWallet.set(r.wallet, []);
    byWallet.get(r.wallet).push(r);
  }
  const out = [];
  for (const [wallet, trades] of byWallet) {
    trades.sort((a, b) => a.ts - b.ts);
    let afterDrop = 0, buysAfterDrop = 0, afterRise = 0, sellsAfterRise = 0, buys = 0;
    const hours = new Set();
    for (const t of trades) {
      hours.add(new Date(t.ts * 1000).getUTCHours());
      if (t.side === "buy") buys++;
      const r = ret1hBefore(series, t.ts);
      if (r === null) continue;
      if (r <= -MOVE) (afterDrop++, t.side === "buy" && buysAfterDrop++);
      if (r >= MOVE) (afterRise++, t.side === "sell" && sellsAfterRise++);
    }
    // Reaction speed: minutes from a move's start to this wallet's first trade within 6 hours.
    const reactions = [];
    let k = 0;
    for (const e of events) {
      while (k < trades.length && trades[k].ts < e.ts) k++;
      if (k < trades.length && trades[k].ts - e.ts <= REACT_WINDOW) reactions.push((trades[k].ts - e.ts) / 60);
    }
    const volume = trades.reduce((s, t) => s + t.usdc, 0);
    out.push({
      wallet,
      trades: trades.length,
      volume,
      volumeShare: volume / totalVolume,
      medianSize: median(trades.map((t) => t.usdc)),
      buyShare: buys / trades.length,
      buyVolume: trades.reduce((s, t) => s + (t.side === "buy" ? t.usdc : 0), 0),
      buysAfterDrop,
      sellsAfterRise,
      buyShareAfterDrop: afterDrop ? buysAfterDrop / afterDrop : null,
      tradesAfterDrop: afterDrop,
      sellShareAfterRise: afterRise ? sellsAfterRise / afterRise : null,
      tradesAfterRise: afterRise,
      reactionMinutes: median(reactions),
      activeHours: hours.size,
      firstTs: trades[0].ts,
      lastTs: trades.at(-1).ts,
    });
  }
  return { wallets: out, events, totalVolume };
}
