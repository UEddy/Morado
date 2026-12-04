// HBAR in USD on mainnet now: slot0 of the SaucerSwap V2 WHBAR/USDC 0.15% pool (0.0.3964804) through the
// mainnet mirror node, the same read as scripts/lib/saucerswap.mjs. The agent is valued at this price.
const MIRROR = "https://mainnet.mirrornode.hedera.com";
const POOL = "0xc5b707348da504e9be1bd4e21525459830e7b11d"; // token0 USDC (6), token1 WHBAR (8)

export async function hbarUsd() {
  try {
    const res = await fetch(`${MIRROR}/api/v1/contracts/call`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: POOL, data: "0x3850c7bd", block: "latest" }),
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const sqrt = BigInt((await res.json()).result.slice(0, 66));
    const ratio = (Number(sqrt) / 2 ** 96) ** 2;
    return 1 / ((ratio * 1e6) / 1e8);
  } catch {
    return null;
  }
}
