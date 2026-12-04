// 5-minute bars for the backtest: close, buy and sell volume, swap count and largest trade, per market.
// Built from every swap (no wallet lookup), stored as data/<market>/bars/YYYY-MM.csv.gz.
// Usage: node collector/bars.mjs <eth|hbar> --from 2025-11-27 --to 2026-12-04 [--parallel 6]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { MAINNET_MIRROR, mirrorPages, pool } from "../lib/mirror.mjs";
import { HBAR_POOL, decodeSwap as decodeHbar } from "./hedera.mjs";
import { ETH_POOL, graphQuery } from "./uniswap.mjs";

export const BAR = 300;
const COLS = ["t", "close", "buy_usd", "sell_usd", "n", "max_trade_usd"];
const root = new URL("..", import.meta.url).pathname;

export async function hbarDay(from) {
  const out = [];
  for await (const l of mirrorPages(
    MAINNET_MIRROR,
    `/api/v1/contracts/${HBAR_POOL.poolId}/results/logs?topic0=${HBAR_POOL.swapTopic}&timestamp=gte:${from}&timestamp=lt:${from + 86400}&limit=100&order=asc`,
    "logs",
  )) {
    if (l.topics[0] !== HBAR_POOL.swapTopic) continue;
    const s = decodeHbar(l);
    out.push({ ts: Number(s.ts), side: s.side, usdc: s.usdc, price: s.price });
  }
  return out;
}

const ETH_SWAPS = `query($pool: String!, $from: BigInt!, $to: BigInt!) {
  swaps(first: 1000, orderBy: timestamp, orderDirection: asc, where: { pool: $pool, timestamp_gte: $from, timestamp_lt: $to }) {
    timestamp logIndex amount0 sqrtPriceX96 transaction { id }
  }
}`;

export async function ethDay(from) {
  const seen = new Map();
  let cursor = from;
  for (;;) {
    const { swaps } = await graphQuery(ETH_POOL.subgraph, ETH_SWAPS, { pool: ETH_POOL.pool, from: String(cursor), to: String(from + 86400) });
    let added = 0;
    for (const s of swaps) {
      const k = `${s.transaction.id}#${s.logIndex}`;
      if (!seen.has(k)) (seen.set(k, s), added++);
    }
    if (swaps.length < 1000) break;
    const last = Number(swaps.at(-1).timestamp);
    if (!added || last === cursor) throw new Error(`more than 1000 swaps at ${cursor}`);
    cursor = last;
  }
  return [...seen.values()].map((s) => {
    const usdc = Number(s.amount0);
    return {
      ts: Number(s.timestamp) + Number(s.logIndex) * 1e-6, // keeps same-block order
      side: usdc > 0 ? "buy" : "sell",
      usdc: Math.abs(usdc),
      price: (2 ** 192 / Number(s.sqrtPriceX96) ** 2) * 10 ** (ETH_POOL.baseDecimals - ETH_POOL.usdcDecimals),
    };
  });
}

export function toBars(swaps, from, to) {
  swaps.sort((a, b) => a.ts - b.ts);
  const bars = new Map();
  for (const s of swaps) {
    const t = Math.floor(s.ts / BAR) * BAR;
    if (t < from || t >= to) continue;
    const b = bars.get(t) ?? { t, close: 0, buy_usd: 0, sell_usd: 0, n: 0, max_trade_usd: 0 };
    b.close = s.price;
    s.side === "buy" ? (b.buy_usd += s.usdc) : (b.sell_usd += s.usdc);
    b.n++;
    b.max_trade_usd = Math.max(b.max_trade_usd, s.usdc);
    bars.set(t, b);
  }
  return [...bars.values()];
}

const fmt = (b) => [b.t, Number(b.close.toPrecision(10)), b.buy_usd.toFixed(2), b.sell_usd.toFixed(2), b.n, b.max_trade_usd.toFixed(2)].join(",");

export function readBars(market, month) {
  const f = join(root, "data", market, "bars", `${month}.csv.gz`);
  if (!existsSync(f)) return [];
  const [, ...lines] = gunzipSync(readFileSync(f)).toString("utf8").trim().split("\n");
  return lines.map((l) => {
    const v = l.split(",").map(Number);
    return Object.fromEntries(COLS.map((c, i) => [c, v[i]]));
  });
}

// Live bars for [from, to) in seconds, fetched day by day (used by the forecast and scoring jobs).
export async function liveBars(market, from, to) {
  const fetchDay = { eth: ethDay, hbar: hbarDay }[market];
  const days = [];
  for (let d = Math.floor(from / 86400) * 86400; d < to; d += 86400) days.push(d);
  const perDay = await pool(days, 4, async (d) => toBars(await fetchDay(d), Math.max(d, from), Math.min(d + 86400, to)));
  return perDay.flat().sort((a, b) => a.t - b.t);
}

async function main() {
  const [market, ...args] = process.argv.slice(2);
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const fetchDay = { eth: ethDay, hbar: hbarDay }[market];
  if (!fetchDay) throw new Error("usage: node collector/bars.mjs <eth|hbar> --from YYYY-MM-DD --to YYYY-MM-DD");
  const from = Date.parse(`${opt("--from")}T00:00:00Z`) / 1000;
  const to = Date.parse(`${opt("--to")}T00:00:00Z`) / 1000;
  const months = new Map();
  for (let d = from; d < to; d += 86400) {
    const m = new Date(d * 1000).toISOString().slice(0, 7);
    if (!months.has(m)) months.set(m, []);
    months.get(m).push(d);
  }
  const parallel = Number(opt("--parallel", 6));
  for (const [month, days] of months) {
    const file = join(root, "data", market, "bars", `${month}.csv.gz`);
    const done = readBars(market, month);
    const doneDays = new Set(done.map((b) => Math.floor(b.t / 86400) * 86400));
    const todo = days.filter((d) => !doneDays.has(d));
    if (!todo.length) continue;
    const t0 = Date.now();
    const perDay = await pool(todo, parallel, async (d) => toBars(await fetchDay(d), d, d + 86400));
    const all = [...done, ...perDay.flat()].sort((a, b) => a.t - b.t);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, gzipSync([COLS.join(","), ...all.map(fmt)].join("\n") + "\n", { level: 9 }));
    console.log(`${market} ${month}: ${todo.length} days, ${all.length} bars, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
