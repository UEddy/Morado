// M0 check 1 (Uniswap): pick the ETH/USDC pool with the most volume (v3 0.05% or v4) and pull
// recent swaps from it through The Graph, confirming each has wallet, direction, size, price and time.
// Subgraph IDs: developers.uniswap.org/docs/ecosystem/subgraphs/overview (checked at M0).
// Usage: THEGRAPH_API_KEY=... node scripts/m0/uniswap-swaps.mjs [count]
const key = process.env.THEGRAPH_API_KEY;
if (!key) throw new Error("THEGRAPH_API_KEY is not set");
const SUBGRAPH = {
  v3: "5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV",
  v4: "DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G",
};
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const ETH = "0x0000000000000000000000000000000000000000"; // native ETH in v4
const target = Number(process.argv[2] ?? 1000);

async function gql(version, query, variables = {}) {
  const res = await fetch(`https://gateway.thegraph.com/api/subgraphs/id/${SUBGRAPH[version]}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`${version}: ${res.status} ${JSON.stringify(body.errors ?? body)}`);
  return body.data;
}

const since = Math.floor(Date.now() / 1000) - 7 * 86400;
const poolQuery = `query($a: String!, $b: String!, $since: Int!) {
  pools(where: { token0: $a, token1: $b }, orderBy: volumeUSD, orderDirection: desc, first: 10) {
    id feeTier volumeUSD token0 { symbol decimals } token1 { symbol decimals }
    poolDayData(where: { date_gte: $since }, first: 7) { volumeUSD }
  }
}`;
// Token order is by address: USDC < WETH in v3; native ETH (0x0) < USDC in v4.
const v3 = (await gql("v3", poolQuery, { a: USDC, b: WETH, since })).pools;
// The v4 subgraph can be unqueryable (indexing errors, no indexer attestation); record that and go on with v3.
let v4 = [];
let v4Error = null;
try {
  v4 = (await gql("v4", poolQuery, { a: ETH, b: USDC, since })).pools;
} catch (e) {
  v4Error = String(e.message).slice(0, 300);
}
const week = (p) => p.poolDayData.reduce((s, d) => s + Number(d.volumeUSD), 0);
const candidates = [
  ...v3.map((p) => ({ version: "v3", ...p, week: week(p) })),
  ...v4.map((p) => ({ version: "v4", ...p, week: week(p) })),
].sort((a, b) => b.week - a.week);
const best = candidates[0];

const swapsQuery = `query($pool: String!, $first: Int!, $before: BigInt!) {
  swaps(where: { pool: $pool, timestamp_lt: $before }, orderBy: timestamp, orderDirection: desc, first: $first) {
    id timestamp origin amount0 amount1 amountUSD sqrtPriceX96 transaction { id }
  }
}`;
const swaps = [];
let before = String(Math.floor(Date.now() / 1000) + 60);
while (swaps.length < target) {
  const page = (await gql(best.version, swapsQuery, { pool: best.id, first: 1000, before })).swaps;
  if (!page.length) break;
  swaps.push(...page);
  before = page.at(-1).timestamp; // may skip swaps sharing the last second; fine for this check
}
swaps.length = Math.min(swaps.length, target);

const usdcIs0 = best.token0.symbol === "USDC";
const rows = swaps.map((s) => {
  const usdc = Number(usdcIs0 ? s.amount0 : s.amount1);
  const eth = Number(usdcIs0 ? s.amount1 : s.amount0);
  return {
    time: new Date(Number(s.timestamp) * 1000).toISOString(),
    wallet: s.origin,
    direction: usdc > 0 ? "buy_eth" : "sell_eth", // pool received USDC means the trader bought ETH
    sizeUsdc: Math.abs(usdc),
    priceUsdcPerEth: Math.abs(usdc / eth),
    tx: s.transaction.id,
  };
});
const complete = rows.filter((r) => r.wallet && r.sizeUsdc > 0 && Number.isFinite(r.priceUsdcPerEth) && r.time);
console.log(
  JSON.stringify(
    {
      candidates: candidates.map((c) => ({ version: c.version, id: c.id, feeTier: c.feeTier, volume7dUsd: Math.round(c.week) })),
      v4Error,
      chosen: { version: best.version, id: best.id, feeTier: best.feeTier },
      pulled: rows.length,
      complete: complete.length,
      wallets: new Set(rows.map((r) => r.wallet)).size,
      newest: rows[0]?.time,
      oldest: rows.at(-1)?.time,
      sample: rows.slice(0, 3),
    },
    null,
    2,
  ),
);
if (complete.length < target) process.exit(1);
