// M0 check 1 (Hedera): pull recent swaps from the SaucerSwap V2 WHBAR/USDC pool
// through the public mirror node and confirm each has wallet, direction, size, price and time.
// Usage: node scripts/m0/hedera-swaps.mjs [count]
const MIRROR = process.env.HEDERA_MAINNET_MIRROR ?? "https://mainnet.mirrornode.hedera.com";
const POOL = "0.0.3964804"; // 0xc5b707348da504e9be1bd4e21525459830e7b11d, fee 1500
const SWAP_TOPIC = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const USDC_DECIMALS = 6; // token0: USDC 0.0.456858
const WHBAR_DECIMALS = 8; // token1: WHBAR 0.0.1456986
const target = Number(process.argv[2] ?? 1000);

async function get(path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(MIRROR + path);
    if (res.ok) return res.json();
    if (res.status !== 429 && res.status < 500) throw new Error(`${res.status} ${path}`);
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
  throw new Error(`retries exhausted ${path}`);
}

function int256(hex) {
  const v = BigInt("0x" + hex);
  return v >= 1n << 255n ? v - (1n << 256n) : v;
}

const logs = [];
let next = `/api/v1/contracts/${POOL}/results/logs?limit=100&order=desc`;
while (logs.length < target && next) {
  const page = await get(next);
  for (const l of page.logs) if (l.topics[0] === SWAP_TOPIC) logs.push(l);
  next = page.links?.next;
}
logs.length = Math.min(logs.length, target);

const fromByHash = new Map();
const hashes = [...new Set(logs.map((l) => l.transaction_hash))];
for (let i = 0; i < hashes.length; i += 10) {
  await Promise.all(
    hashes.slice(i, i + 10).map(async (h) => {
      const r = await get(`/api/v1/contracts/results/${h}`);
      fromByHash.set(h, r.from);
    }),
  );
}

const swaps = logs.map((l) => {
  const d = l.data.slice(2);
  const amount0 = int256(d.slice(0, 64)); // USDC, pool perspective
  const amount1 = int256(d.slice(64, 128)); // WHBAR, pool perspective
  const sqrtPriceX96 = BigInt("0x" + d.slice(128, 192));
  // sqrtP^2 / 2^192 is token1 raw per token0 raw (WHBAR raw per USDC raw)
  const p = Number(sqrtPriceX96) ** 2 / 2 ** 192;
  const priceUsdcPerHbar = (1 / p) * 10 ** (WHBAR_DECIMALS - USDC_DECIMALS);
  const execPrice = Math.abs(Number(amount0)) / 10 ** USDC_DECIMALS / (Math.abs(Number(amount1)) / 10 ** WHBAR_DECIMALS);
  return {
    time: new Date(Number(l.timestamp.split(".")[0]) * 1000).toISOString(),
    wallet: fromByHash.get(l.transaction_hash),
    direction: amount0 > 0n ? "buy_hbar" : "sell_hbar",
    sizeUsdc: Math.abs(Number(amount0)) / 10 ** USDC_DECIMALS,
    priceUsdcPerHbar,
    execPrice,
    tx: l.transaction_hash,
  };
});

const complete = swaps.filter(
  (s) => s.wallet && s.direction && s.sizeUsdc > 0 && Number.isFinite(s.priceUsdcPerHbar) && s.time,
);
console.log(
  JSON.stringify(
    {
      pool: POOL,
      pulled: swaps.length,
      complete: complete.length,
      wallets: new Set(swaps.map((s) => s.wallet)).size,
      newest: swaps[0]?.time,
      oldest: swaps.at(-1)?.time,
      sample: swaps.slice(0, 3),
    },
    null,
    2,
  ),
);
if (complete.length < target) process.exit(1);
