// M4: lists every transaction the ENS owner sent between two blocks and checks each receipt.
// Usage: SEPOLIA_RPC_URL=... node scripts/m4/owner-txs.mjs
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
const c = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL, { batch: true }) });
const OWNER = "0x4bad19d2fae49b2af516d060a2de704fbe94f727";
const from = 12269530n, to = 12269953n;
const txs = [];
const blocks = [];
for (let b = from; b <= to; b++) blocks.push(b);
for (let i = 0; i < blocks.length; i += 25) {
  const got = await Promise.all(blocks.slice(i, i + 25).map((n) => c.getBlock({ blockNumber: n, includeTransactions: true })));
  for (const blk of got) for (const t of blk.transactions) if (t.from.toLowerCase() === OWNER) txs.push({ hash: t.hash, nonce: t.nonce, to: t.to, block: Number(blk.number), gas: t.gas, input: t.input.slice(0, 10) });
}
const rec = [];
for (let i = 0; i < txs.length; i += 20) rec.push(...(await Promise.all(txs.slice(i, i + 20).map((t) => c.getTransactionReceipt({ hash: t.hash })))));
const nonces = txs.map((t) => t.nonce).sort((a, b) => a - b);
const failed = rec.filter((r) => r.status !== "success");
const gasUsed = rec.reduce((s, r) => s + r.gasUsed, 0n);
const now = await c.getTransactionCount({ address: OWNER });
const byTo = {};
txs.forEach((t) => (byTo[`${t.to}`] = (byTo[`${t.to}`] ?? 0) + 1));
console.log(JSON.stringify({ count: txs.length, firstNonce: nonces[0], lastNonce: nonces.at(-1), contiguous: nonces.every((n, i) => !i || n === nonces[i - 1] + 1), ownerNonceNow: now, failed: failed.map((r) => r.transactionHash), firstBlock: Math.min(...txs.map((t) => t.block)), lastBlock: Math.max(...txs.map((t) => t.block)), gasUsed: gasUsed.toString(), maxGasUsed: Math.max(...rec.map((r) => Number(r.gasUsed))), byTo, firstTx: txs.sort((a,b)=>a.nonce-b.nonce)[0].hash, lastTx: txs.at(-1).hash }, null, 1));
