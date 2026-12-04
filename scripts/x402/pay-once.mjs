// End-to-end check of the paid forecast feed, run in GitHub Actions (x402-pay.yml) with the agent key: the agent pays
// the live feed once through the x402.org facilitator, then the payment is read back from the Hedera mirror node.
// Usage: node scripts/x402/pay-once.mjs [--dry-run]   (a dry run only reads the feed's 402 quote)
import { X402, hbar } from "../../ledger/x402-config.mjs";
import { payAndFetch, quote, x402Key } from "../../agent/x402.mjs";

const q = await quote();
console.log(`feed quote: ${hbar(q.amount)} HBAR (${q.amount} tinybar of ${q.asset}) to ${q.payTo} on ${q.network}`);
if (q.payTo !== X402.payTo || q.asset !== X402.asset || BigInt(q.amount) > BigInt(X402.windowCapTinybar)) throw new Error("the quote is outside the configured payee, asset or cap; not paying");
if (process.argv.includes("--dry-run")) process.exit(0);

const accountId = process.env.HEDERA_AGENT_ACCOUNT_ID;
const r = await payAndFetch({ accountId, privateKey: x402Key() });
console.log(`paid: transaction ${r.tx}, payer ${r.payer}`);
const o = r.data.markets.hbar?.open, n = r.data.markets.hbar?.next;
console.log(`feed answered for ${Object.keys(r.data.markets).join(", ")}; HBAR open window ${o ? `${o.topic}:${o.seq}` : "none"}, next ${n ? `${n.topic}:${n.seq}` : "none yet"}`);

// The settlement transaction on the mirror node (testnet transaction IDs are written account-seconds-nanos there).
const id = r.tx.replace("@", "-").replace(/\.(\d+)$/, "-$1");
for (let i = 0; i < 12; i++) {
  const res = await fetch(`https://testnet.mirrornode.hedera.com/api/v1/transactions/${id}`);
  if (res.ok) {
    const t = (await res.json()).transactions?.[0];
    const move = (acct) => t?.transfers?.find((x) => x.account === acct)?.amount;
    console.log(`mirror: ${t.name} ${t.result}; ${accountId} ${move(accountId)} tinybar, ${X402.payTo} +${move(X402.payTo)} tinybar, https://hashscan.io/testnet/transaction/${r.tx}`);
    if (t.result !== "SUCCESS" || move(X402.payTo) !== Number(q.amount) || !(move(accountId) < 0)) throw new Error("the settled transfer does not match the quote");
    process.exit(0);
  }
  await new Promise((s) => setTimeout(s, 4000));
}
throw new Error(`transaction ${id} not on the mirror node after 48 s`);
