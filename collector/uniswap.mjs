// Collector for Uniswap v3 USDC/WETH 0.05% on Ethereum mainnet (D3), via The Graph.
// Subgraph: developers.uniswap.org/docs/ecosystem/subgraphs/overview (v3 mainnet). Wallet = swap.origin.
// Usage: THEGRAPH_API_KEY=... node collector/uniswap.mjs [--days 60] [--end YYYY-MM-DD] [--force]
import { existsSync } from "node:fs";
import { pool, sleep } from "../lib/mirror.mjs";
import { swapPath, utcDays, writeSwaps } from "../lib/swaps.mjs";

export const ETH_POOL = {
  market: "eth",
  subgraph: "5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV",
  pool: "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640", // token0 USDC (6), token1 WETH (18), fee 500
  usdcDecimals: 6,
  baseDecimals: 18,
};

export async function graphQuery(subgraph, query, variables, attempts = 6) {
  const key = process.env.THEGRAPH_API_KEY;
  if (!key) throw new Error("THEGRAPH_API_KEY is not set");
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`https://gateway.thegraph.com/api/subgraphs/id/${subgraph}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ query, variables }),
      });
      const body = await res.json();
      if (res.ok && !body.errors) return body.data;
      if (i === attempts - 1) throw new Error(`${res.status} ${JSON.stringify(body.errors ?? body).slice(0, 300)}`);
    } catch (e) {
      if (i === attempts - 1) throw e;
    }
    await sleep(1000 * 2 ** i);
  }
}

const SWAPS = `query($pool: String!, $from: BigInt!, $to: BigInt!) {
  swaps(first: 1000, orderBy: timestamp, orderDirection: asc,
        where: { pool: $pool, timestamp_gte: $from, timestamp_lt: $to }) {
    id timestamp logIndex origin amount0 amount1 sqrtPriceX96 transaction { id }
  }
}`;

export function decodeSwap(s, p = ETH_POOL) {
  const usdc = Number(s.amount0);
  const sqrtP = Number(s.sqrtPriceX96);
  return {
    ts: s.timestamp,
    tx: s.transaction.id,
    log_index: s.logIndex,
    wallet: s.origin,
    side: usdc > 0 ? "buy" : "sell", // pool received USDC: trader bought ETH
    usdc: Math.abs(usdc),
    base: Math.abs(Number(s.amount1)),
    price: (2 ** 192 / sqrtP ** 2) * 10 ** (p.baseDecimals - p.usdcDecimals),
  };
}

export async function collectWindow(fromSec, toSec, p = ETH_POOL) {
  const seen = new Map();
  let from = fromSec;
  for (;;) {
    const { swaps } = await graphQuery(p.subgraph, SWAPS, { pool: p.pool, from: String(from), to: String(toSec) });
    let added = 0;
    for (const s of swaps) {
      // Key on the on-chain event; the subgraph can hold two entities for one log.
      const k = `${s.transaction.id}#${s.logIndex}`;
      if (!seen.has(k)) (seen.set(k, s), added++);
    }
    if (swaps.length < 1000) break;
    const last = Number(swaps.at(-1).timestamp);
    if (!added || last === from) throw new Error(`more than 1000 swaps at timestamp ${from}`);
    from = last; // swaps at `last` are fetched again and de-duplicated
  }
  const rows = [...seen.values()]
    .map((s) => decodeSwap(s, p))
    .sort((a, b) => a.ts - b.ts || a.log_index - b.log_index);
  return { rows };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const days = utcDays(opt("--end") ? new Date(`${opt("--end")}T00:00:00Z`) : new Date(), Number(opt("--days", 60)));
  const force = args.includes("--force");
  const root = new URL("..", import.meta.url).pathname;
  const todo = days.filter((d) => force || !existsSync(swapPath(root, "eth", d)));
  console.log(`eth: ${days.length} days, ${todo.length} to collect`);
  await pool(todo, Number(opt("--parallel", 3)), async (day) => {
    const t0 = Date.now();
    const from = Date.parse(`${day}T00:00:00Z`) / 1000;
    const { rows } = await collectWindow(from, from + 86400);
    writeSwaps(swapPath(root, "eth", day), rows);
    const wallets = new Set(rows.map((r) => r.wallet)).size;
    console.log(`${day} swaps=${rows.length} wallets=${wallets} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
