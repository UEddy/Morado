// Builds persona clusters for one market from its stored swaps (plan 5.1, D8). No model calls:
// descriptions and ENS labels are added later from these statistics.
// Usage: node personas/build.mjs <eth|hbar> [--days 60]
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { listDays, readSwaps, swapPath, utcDays } from "../lib/swaps.mjs";
import { MIN_TRADES, walletFeatures } from "./features.mjs";
import { SEED, chooseK, kmeans, standardize } from "./cluster.mjs";

const REACT_CAP_MIN = 360;
const median = (xs) => {
  const s = xs.filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

// Shrink conditional shares toward the wallet's own base rate when it has few trades after moves.
function smoothed(w) {
  const prior = 2;
  return {
    dropBuy: (w.buyShareAfterDrop ?? 0) * w.tradesAfterDrop / (w.tradesAfterDrop + prior) + (w.buyShare * prior) / (w.tradesAfterDrop + prior),
    riseSell: (w.sellShareAfterRise ?? 0) * w.tradesAfterRise / (w.tradesAfterRise + prior) + ((1 - w.buyShare) * prior) / (w.tradesAfterRise + prior),
  };
}

export const FEATURES = ["log10 trades", "log10 median size", "log10 volume share", "buy share after drop", "sell share after rise", "reaction minutes / 360", "active hours / 24"];

export function vector(w) {
  const s = smoothed(w);
  return [
    Math.log10(w.trades),
    Math.log10(Math.max(w.medianSize, 1e-6)),
    Math.log10(Math.max(w.volumeShare, 1e-12)),
    s.dropBuy,
    s.riseSell,
    Math.min(w.reactionMinutes ?? REACT_CAP_MIN, REACT_CAP_MIN) / REACT_CAP_MIN,
    w.activeHours / 24,
  ];
}

function card(members, totalVolume) {
  const sum = (f) => members.reduce((s, w) => s + f(w), 0);
  const volume = sum((w) => w.volume);
  const afterDrop = sum((w) => w.tradesAfterDrop);
  const afterRise = sum((w) => w.tradesAfterRise);
  return {
    wallets: members.length,
    trades: sum((w) => w.trades),
    volumeShare: volume / totalVolume,
    stats: {
      medianTrades: median(members.map((w) => w.trades)),
      medianSizeUsd: median(members.map((w) => w.medianSize)),
      buyVolumeShare: sum((w) => w.buyVolume) / volume,
      buyShareAfterDrop: afterDrop ? sum((w) => w.buysAfterDrop) / afterDrop : null,
      tradesAfterDrop: afterDrop,
      sellShareAfterRise: afterRise ? sum((w) => w.sellsAfterRise) / afterRise : null,
      tradesAfterRise: afterRise,
      medianReactionMinutes: median(members.map((w) => w.reactionMinutes)),
      medianActiveHours: median(members.map((w) => w.activeHours)),
    },
  };
}

export function buildPersonas(rows, { log = () => {} } = {}) {
  const { wallets, events, totalVolume } = walletFeatures(rows);
  const active = wallets.filter((w) => w.trades >= MIN_TRADES).sort((a, b) => (a.wallet < b.wallet ? -1 : 1));
  const occasional = wallets.filter((w) => w.trades < MIN_TRADES);
  const { Z, mean, sd } = standardize(active.map(vector));
  const choice = chooseK(Z, { log });
  const { labels } = kmeans(Z, choice.k);
  const groups = Array.from({ length: choice.k }, () => []);
  active.forEach((w, i) => groups[labels[i]].push(w));
  const personas = groups
    .map((g) => ({ kind: "cluster", ...card(g, totalVolume) }))
    .concat(occasional.length ? [{ kind: "occasional", ...card(occasional, totalVolume) }] : [])
    .sort((a, b) => b.volumeShare - a.volumeShare)
    .map((p, i) => ({ id: `p${String(i + 1).padStart(2, "0")}`, ...p }));
  return {
    method: {
      features: FEATURES,
      minTrades: MIN_TRADES,
      seed: SEED,
      kRule: "elbow of k-means inertia for k = 2..min(floor(active/10), 100)",
      k: choice.k,
      kmax: choice.kmax,
      curve: choice.curve,
      standardization: { mean, sd },
    },
    summary: {
      swaps: rows.length,
      wallets: wallets.length,
      activeWallets: active.length,
      occasionalWallets: occasional.length,
      moveEvents: events.length,
      from: new Date(rows.reduce((m, r) => Math.min(m, r.ts), Infinity) * 1000).toISOString(),
      to: new Date(rows.reduce((m, r) => Math.max(m, r.ts), -Infinity) * 1000).toISOString(),
    },
    personas,
  };
}

async function main() {
  const [market, ...args] = process.argv.slice(2);
  if (!["eth", "hbar"].includes(market)) throw new Error("usage: node personas/build.mjs <eth|hbar> [--days 60] [--end YYYY-MM-DD] [--out personas.json]");
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const days = Number(opt("--days", 60));
  const end = opt("--end", null); // exclusive; default: the latest stored day + 1
  const outName = opt("--out", "personas.json");
  const root = new URL("..", import.meta.url).pathname;
  const files = listDays(root, market).filter((d) => !end || d < end).slice(-days);
  // The window must be exactly `days` consecutive days.
  const expected = utcDays(new Date(Date.parse(`${files.at(-1)}T00:00:00Z`) + 86400000), days);
  if (files.join() !== expected.join()) throw new Error(`${market}: missing days in ${expected[0]}..${expected.at(-1)}`);
  const rows = files.flatMap((d) => readSwaps(swapPath(root, market, d)));
  console.log(`${market}: ${files.length} days, ${rows.length} swaps`);
  const t0 = Date.now();
  const out = buildPersonas(rows, { log: (m) => process.stderr.write(m + "\n") });
  out.summary.days = files;
  mkdirSync(join(root, "data", market), { recursive: true });
  writeFileSync(join(root, "data", market, outName), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify({ ...out.summary, days: files.length, k: out.method.k, kmax: out.method.kmax, personas: out.personas.length, seconds: (Date.now() - t0) / 1000 }));
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
