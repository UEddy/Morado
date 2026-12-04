// The "before" line: the last 48 hourly closes of the ETH/USDC pool, read live from the Uniswap v3
// subgraph (same pool and subgraph as collector/uniswap.mjs). Needs THEGRAPH_API_KEY on the server.
const SUBGRAPH = "5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV";
const POOL = "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640";
const Q = `query($pool: String!) { poolHourDatas(first: 48, orderBy: periodStartUnix, orderDirection: desc, where: { pool: $pool }) { periodStartUnix close } }`;

export async function ethHourly() {
  const key = process.env.THEGRAPH_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`https://gateway.thegraph.com/api/subgraphs/id/${SUBGRAPH}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ query: Q, variables: { pool: POOL } }),
      next: { revalidate: 300 },
    });
    const body = await res.json();
    const rows = body?.data?.poolHourDatas ?? [];
    const points = rows.map((h) => ({ t: Number(h.periodStartUnix), p: Number(h.close) })).filter((h) => h.p > 0).reverse();
    return points.length > 4 ? points : null;
  } catch {
    return null;
  }
}
