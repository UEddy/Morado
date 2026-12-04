// The agent's side of the paid forecast feed (x402, Hedera testnet, HBAR, x402.org facilitator). The agent pays the feed
// once per window, before it decides. Pure helpers plus the payer; the Agent Kit tool and its spend policy are in kit.mjs.
import { x402Client } from "@x402/core/client";
import { wrapFetchWithPayment, decodePaymentResponseHeader } from "@x402/fetch";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { PrivateKey, createClientHederaSigner } from "@x402/hedera";
import { X402 } from "../ledger/x402-config.mjs";

// The quote the feed makes without payment: { amount (tinybar), asset, payTo, network } from its 402 answer.
export async function quote(url = X402.feedUrl, fetchFn = fetch) {
  const res = await fetchFn(url, { headers: { accept: "application/json" } });
  if (res.status !== 402) throw new Error(`the feed answered ${res.status}, not a 402 quote`);
  const header = res.headers.get("payment-required");
  const body = header ? JSON.parse(Buffer.from(header, "base64").toString("utf8")) : await res.json();
  const accepts = (body.accepts ?? []).filter((a) => a.scheme === "exact" && a.network === X402.network);
  if (!accepts.length) throw new Error(`the feed quotes no exact ${X402.network} payment`);
  const a = accepts[0];
  return { amount: String(a.amount), asset: a.asset, payTo: a.payTo, network: a.network };
}

// Pays the feed and returns { data, tx, amount, payer }. `tx` is the settlement transaction ID (Hedera testnet).
export async function payAndFetch({ accountId, privateKey, url = X402.feedUrl, fetchFn = fetch }) {
  const signer = createClientHederaSigner(accountId, privateKey, { network: X402.network });
  // The client's own spend control: HBAR on this network only, never more than the window cap in one payment.
  const client = new x402Client()
    .register("hedera:*", new ExactHederaScheme(signer))
    .setSpendControls({ allowedAssets: [{ network: X402.network, asset: X402.asset, maxAmountPerPayment: X402.windowCapTinybar }] });
  const res = await wrapFetchWithPayment(fetchFn, client)(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`paid request answered ${res.status}`);
  const settle = decodePaymentResponseHeader(res.headers.get("payment-response") ?? res.headers.get("x-payment-response"));
  if (!settle?.success) throw new Error(`payment not settled: ${settle?.errorReason ?? "no settlement header"}`);
  return { data: await res.json(), tx: settle.transaction, payer: settle.payer, network: settle.network };
}

// Payments the agent already made to the feed since `sinceTs` (Unix seconds), from the mirror node: transactions that
// credit payTo with the agent's account on the debit side. Returns [{ tx, amount }] oldest first.
export async function paidSince(mirror, { payTo, agentId, sinceTs }) {
  const r = await fetch(`${mirror}/api/v1/transactions?account.id=${payTo}&timestamp=gte:${sinceTs}&order=asc&limit=100`);
  if (!r.ok) throw new Error(`mirror ${r.status} reading payments`);
  const out = [];
  for (const t of (await r.json()).transactions ?? []) {
    if (t.result !== "SUCCESS" || t.name !== "CRYPTOTRANSFER") continue;
    const credit = (t.transfers ?? []).find((x) => x.account === payTo)?.amount ?? 0;
    const fromAgent = (t.transfers ?? []).find((x) => x.account === agentId)?.amount ?? 0;
    if (credit > 0 && fromAgent < 0) out.push({ tx: t.transaction_id, amount: credit });
  }
  return out;
}

// The agent's key as @x402/hedera's own PrivateKey class (it bundles its own Hiero SDK copy; mixing copies is avoided),
// parsed the same way as scripts/lib/hedera.mjs. Never printed.
export function x402Key(raw = process.env.HEDERA_AGENT_PRIVATE_KEY, type = process.env.HEDERA_KEY_TYPE) {
  if (!raw) throw new Error("HEDERA_AGENT_PRIVATE_KEY must be set");
  if (type === "ED25519") return PrivateKey.fromStringED25519(raw);
  if (type === "ECDSA") return PrivateKey.fromStringECDSA(raw);
  return PrivateKey.fromStringDer(raw);
}
