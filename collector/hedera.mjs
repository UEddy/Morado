// Collector for SaucerSwap V2 WHBAR/USDC 0.15% on Hedera mainnet (D3), via the public mirror node.
// Wallet = the EVM `from` of the transaction that produced the swap. Most swaps go through the
// SaucerSwap V2 router or a few bot or aggregator contracts, so paged reads of those contracts' results
// per window resolve them; only the remainder is looked up one transaction at a time.
// Usage: node collector/hedera.mjs [--days 60] [--end YYYY-MM-DD] [--force]
import { existsSync } from "node:fs";
import { MAINNET_MIRROR, mirrorGet, mirrorPages, pool } from "../lib/mirror.mjs";
import { swapPath, utcDays, writeSwaps } from "../lib/swaps.mjs";

export const HBAR_POOL = {
  market: "hbar",
  poolId: "0.0.3964804", // 0xc5b707348da504e9be1bd4e21525459830e7b11d, factory getPool(WHBAR, USDC, 1500)
  routerId: "0.0.3949434", // SaucerSwapV2SwapRouter
  swapTopic: "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67",
  usdcDecimals: 6, // token0 USDC 0.0.456858
  baseDecimals: 8, // token1 WHBAR 0.0.1456986
};

function int256(hex) {
  const v = BigInt("0x" + hex);
  return v >= 1n << 255n ? v - (1n << 256n) : v;
}

export function decodeSwap(log, p = HBAR_POOL) {
  const d = log.data.slice(2);
  const amount0 = int256(d.slice(0, 64));
  const amount1 = int256(d.slice(64, 128));
  const sqrtP = Number(BigInt("0x" + d.slice(128, 192)));
  const tokenPerUsdc = sqrtP ** 2 / 2 ** 192; // token1 raw per token0 raw
  return {
    ts: log.timestamp,
    tx: log.transaction_hash,
    log_index: log.index,
    side: amount0 > 0n ? "buy" : "sell", // pool received USDC: trader bought HBAR
    usdc: Math.abs(Number(amount0)) / 10 ** p.usdcDecimals,
    base: Math.abs(Number(amount1)) / 10 ** p.baseDecimals,
    price: (1 / tokenPerUsdc) * 10 ** (p.baseDecimals - p.usdcDecimals),
  };
}

const range = (from, to) => `timestamp=gte:${from}&timestamp=lt:${to}`;

export async function collectWindow(fromSec, toSec, p = HBAR_POOL, base = MAINNET_MIRROR) {
  const logs = [];
  for await (const l of mirrorPages(
    base,
    `/api/v1/contracts/${p.poolId}/results/logs?topic0=${p.swapTopic}&${range(fromSec, toSec)}&limit=100&order=asc`,
    "logs",
  )) {
    if (l.topics[0] === p.swapTopic) logs.push(l);
  }
  // Resolve `from` by sweeping the contract results of the contracts that carried the swaps:
  // the router first, then any contract that a sample of the unresolved transactions shows.
  const fromByHash = new Map();
  const hashes = [...new Set(logs.map((l) => l.transaction_hash))];
  const unresolved = () => hashes.filter((h) => !fromByHash.has(h));
  const swept = new Set();
  const sweep = async (contract) => {
    swept.add(contract);
    for await (const r of mirrorPages(
      base,
      `/api/v1/contracts/${contract}/results?${range(fromSec, toSec + 1)}&limit=100&order=asc`,
      "results",
    )) {
      fromByHash.set(r.hash, r.from);
    }
  };
  let sweptCalls = 0;
  if (hashes.length) await sweep(p.routerId);
  for (let round = 0; round < 3 && unresolved().length > 20; round++) {
    const sample = unresolved().filter((_, i, a) => i % Math.ceil(a.length / 10) === 0);
    const found = await pool(sample, 8, (h) => mirrorGet(base, `/api/v1/contracts/results/${h}`));
    sweptCalls += sample.length;
    const counts = {};
    for (const r of found) {
      if (r?.from) fromByHash.set(r.hash, r.from);
      if (r?.to) counts[r.to] = (counts[r.to] ?? 0) + 1;
    }
    const carriers = Object.keys(counts).filter((to) => counts[to] >= 2 && !swept.has(to));
    if (!carriers.length) break;
    for (const to of carriers) await sweep(to);
  }
  const missing = unresolved();
  await pool(missing, 8, async (h) => {
    const r = await mirrorGet(base, `/api/v1/contracts/results/${h}`);
    if (r?.from) fromByHash.set(h, r.from);
  });
  const rows = logs.map((l) => ({ ...decodeSwap(l, p), wallet: fromByHash.get(l.transaction_hash) }));
  const noWallet = rows.filter((r) => !r.wallet).length;
  return {
    rows: rows.filter((r) => r.wallet),
    stats: { swaps: logs.length, txs: hashes.length, contractsSwept: swept.size, sampled: sweptCalls, lookedUp: missing.length, unresolved: noWallet },
  };
}

export async function collectDay(day, p = HBAR_POOL) {
  const from = Date.parse(`${day}T00:00:00Z`) / 1000;
  return collectWindow(from, from + 86400, p);
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const days = utcDays(opt("--end") ? new Date(`${opt("--end")}T00:00:00Z`) : new Date(), Number(opt("--days", 60)));
  const force = args.includes("--force");
  const root = new URL("..", import.meta.url).pathname;
  const todo = days.filter((d) => force || !existsSync(swapPath(root, "hbar", d)));
  console.log(`hbar: ${days.length} days, ${todo.length} to collect`);
  await pool(todo, Number(opt("--parallel", 4)), async (day) => {
    const t0 = Date.now();
    const { rows, stats } = await collectDay(day);
    if (stats.unresolved) throw new Error(`${day}: ${stats.unresolved} swaps without a wallet`);
    writeSwaps(swapPath(root, "hbar", day), rows);
    console.log(`${day} ${JSON.stringify(stats)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
