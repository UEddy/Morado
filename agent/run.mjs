// The agent's two actions after each window opens (plan 5.4, 5.5, 5.6). Both read the forecast for the
// window now open from the HCS record (never from local state) and are idempotent: a rerun does nothing.
//   node agent/run.mjs fee     Sepolia: set MoradoFeeHook's fee from the ETH band, then write each market's
//                              latest-forecast text record on its ENS name (the forecaster's one delegated key).
//   node agent/run.mjs trade   Hedera testnet: one decision per HBAR forecast by agent/rule.mjs (trade, hold, or skip
//                              when the fee is too large), recorded on HCS; trades carry memo "morado forecast <seq>".
//                              Runs on Hedera Agent Kit v4 (agent/kit.mjs): the swap is a custom plugin, the HCS
//                              messages go through the core consensus plugin, and the guardrails are kit policies.
// Add --dry-run to print the decision without sending. Keys come only from the environment.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseAbi, encodeFunctionData, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { Client } from "@hiero-ledger/sdk";
import { addEnsContracts } from "@ensdomains/ensjs";
import { getTextRecord } from "@ensdomains/ensjs/public";
import { agentMessage } from "../ledger/messages.mjs";
import { key, readAll } from "../ledger/topics.mjs";
import { feeForBand } from "../lib/fees.mjs";
import { clientFromEnv, mirrorUrl } from "../scripts/lib/hedera.mjs";
import { SAUCER, estimateGas, gasPriceTinybar, idToAddress, mainnetHbarUsd, path, quoteExactInput, routerAbi } from "../scripts/lib/saucerswap.mjs";
import { decide, minOut, memo, sizeShare } from "./rule.mjs";
import { agentKit } from "./kit.mjs";
import { X402, hbar } from "../ledger/x402-config.mjs";
import { paidSince, payAndFetch, quote, x402Key } from "./x402.mjs";
import { confidenceOf, lowConfidenceReason } from "../lib/confidence.mjs";

const root = new URL("..", import.meta.url).pathname;
const deployments = JSON.parse(readFileSync(`${root}data/sepolia.json`, "utf8"));
// Training-only confidence per forecast class (lib/confidence.mjs): below the base rate, no fee change and no trade.
const calibration = JSON.parse(readFileSync(`${root}data/calibration.json`, "utf8"));
const HOOK_ABI = parseAbi(["function setFee(uint24 newFee, uint64 hcsSequence)", "function fee() view returns (uint24)", "function lastHcsSequence() view returns (uint64)", "function lastUpdate() view returns (uint64)"]);
// ENSv2 PermissionedResolver: writes take the DNS-encoded name; reads go through the Universal Resolver (ensjs),
// since the resolver does not answer the old text(bytes32,string) call directly.
const RESOLVER_ABI = parseAbi(["function setText(bytes name, string key, string value)"]);
const HBAR_RESERVE = 5n * 10n ** 8n; // tinybar kept for fees, never traded
const FALLBACK_GAS = 1_100_000; // when the mirror node cannot simulate the swap (a USDC swap needs its allowance first); the buy on Dec 4 used 910,701
// CryptoApproveAllowance before a USDC swap: 0.05 USD by Hedera's fee schedule, charged in HBAR at the network's
// exchange rate (Dec 4: 1.0268 HBAR charged, at 1,460.8 cents per 30,000 HBAR).
const APPROVE_FEE_USD = 0.05;
async function approveFeeHbar(mirror) {
  const r = (await (await fetch(`${mirror}/api/v1/network/exchangerate`)).json()).current_rate;
  return APPROVE_FEE_USD / (r.cent_equivalent / r.hbar_equivalent / 100);
}

// Incoming test USDC from other accounts after a consensus timestamp (plain transfers, not the agent's swaps).
export async function usdcDeposits(mirror, { accountId, usdc, after }) {
  const r = await (await fetch(`${mirror}/api/v1/transactions?account.id=${accountId}&transactiontype=CRYPTOTRANSFER&timestamp=gt:${after}&order=asc&limit=100`)).json();
  return depositsFrom(r.transactions ?? [], { accountId, usdc });
}
export function depositsFrom(txs, { accountId, usdc }) {
  const ins = txs
    .filter((t) => t.result === "SUCCESS" && !t.transaction_id.startsWith(`${accountId}-`))
    .map((t) => ({ tx: t.transaction_id, units: (t.token_transfers ?? []).filter((x) => x.token_id === usdc && x.account === accountId && x.amount > 0).reduce((a, x) => a + x.amount, 0) }))
    .filter((d) => d.units > 0);
  return ins.length ? { usdc: ins.reduce((a, d) => a + d.units, 0) / 1e6, tx: ins.map((d) => d.tx) } : undefined;
}

// The paid feed's forecast is the one sealed on HCS: same topic, sequence, call and band.
export const matchesRecord = (bought, f) => !!bought && bought.topic === f.topic && bought.seq === Number(f.seq) && bought.direction === f.direction && bought.band === f.band;

// The forecast for the window open now, per market, from the HCS record.
export function openForecasts(record, now = Date.now() / 1000) {
  const out = {};
  for (const m of record) if (m.type === "forecast" && m.start <= now && now < m.end) out[m.market] = m;
  return out;
}

const dns = (name) => toHex(Buffer.concat([...name.split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]));
// Gas from the node's own estimate with headroom, sent as an explicit limit (Foundry's local figure is far too low on Sepolia).
const gasFor = async (pub, req) => ((await pub.estimateContractGas(req)) * 3n) / 2n;

async function fee({ dryRun }) {
  const network = process.env.HEDERA_NETWORK ?? "testnet";
  const rpc = process.env.SEPOLIA_RPC_URL;
  if (!rpc) throw new Error("SEPOLIA_RPC_URL must be set");
  const open = openForecasts(await readAll(mirrorUrl(network)));
  if (!Object.keys(open).length) return console.log("no forecast for the open window; nothing to do");
  const pub = createPublicClient({ chain: sepolia, transport: http(rpc) });
  const key = process.env.FORECASTER_PRIVATE_KEY;
  if (!key && !dryRun) throw new Error("FORECASTER_PRIVATE_KEY must be set");
  const account = key ? privateKeyToAccount(key.startsWith("0x") ? key : `0x${key}`) : null;
  const wallet = account ? createWalletClient({ account, chain: sepolia, transport: http(rpc) }) : null;
  const send = async (req) => {
    const gas = await gasFor(pub, { ...req, account });
    const hash = await wallet.writeContract({ ...req, gas });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${req.functionName} reverted: ${hash}`);
    return hash;
  };

  // 1. The hook's fee follows the ETH twin's volatility band.
  const eth = open.eth;
  if (eth) {
    const hook = deployments.hook.address;
    const want = feeForBand(eth.band);
    const [cur, lastSeq, lastUpdate] = await Promise.all(["fee", "lastHcsSequence", "lastUpdate"].map((f) => pub.readContract({ address: hook, abi: HOOK_ABI, functionName: f })));
    const sealedAt = Number(String(eth.consensusTimestamp).split(".")[0]);
    const conf = confidenceOf(calibration, "eth", "band", eth.band);
    if (Number(lastSeq) === eth.seq && Number(lastUpdate) >= sealedAt) console.log(`hook already follows forecast ${eth.seq} (fee ${cur})`);
    else if (conf?.low) console.log(`fee unchanged at ${cur} for forecast ${eth.seq} (band ${eth.band}): ${lowConfidenceReason(conf)}`);
    else if (Number(lastUpdate) && Date.now() / 1000 < Number(lastUpdate) + 3600) console.log("hook updated less than an hour ago; skipping");
    else if (dryRun) console.log(`would set fee ${cur} -> ${want} (band ${eth.band}, forecast ${eth.seq})`);
    else console.log(`hook fee ${cur} -> ${want} for forecast ${eth.seq}: ${await send({ address: hook, abi: HOOK_ABI, functionName: "setFee", args: [want, BigInt(eth.seq)] })}`);
  }

  // 2. latest-forecast on each market name, the forecaster's one delegated record.
  const resolver = deployments.ens.marketResolver;
  const ens = createPublicClient({ chain: addEnsContracts(sepolia), transport: http(rpc) });
  if ((await pub.getCode({ address: resolver }))?.length > 2) {
    for (const [market, f] of Object.entries(open)) {
      const name = `${market}.morado.eth`;
      const value = JSON.stringify({ seq: f.seq, topic: f.topic, start: f.start, end: f.end, direction: f.direction, band: f.band });
      const cur = await getTextRecord(ens, { name, key: "latest-forecast" });
      if (cur === value) console.log(`${name} latest-forecast already ${f.seq}`);
      else if (dryRun) console.log(`would set ${name} latest-forecast to ${value}`);
      else console.log(`${name} latest-forecast -> ${f.seq}: ${await send({ address: resolver, abi: RESOLVER_ABI, functionName: "setText", args: [dns(name), "latest-forecast", value] })}`);
    }
  } else console.log("market resolver not deployed yet; ENS write skipped");
}

// One decision per HBAR forecast, always written to HCS as an "agent" message: a trade with its transaction ID,
// a hold, or a skip with its reason. Trades execute on testnet; sizes, fees and PnL are valued at the mainnet
// pool price (the testnet pool prices HBAR far from the market).
async function trade({ dryRun }) {
  const network = process.env.HEDERA_NETWORK ?? "testnet";
  if (network !== "testnet") throw new Error("the agent trades on testnet (D6)");
  const mirror = mirrorUrl(network);
  const record = await readAll(mirror);
  const f = openForecasts(record).hbar;
  if (!f) return console.log("no HBAR forecast for the open window; nothing to do");
  // The decision goes to the forecast's own topic.
  const topicId = f.topic;
  if (record.some((m) => m.type === "agent" && key(m.topic, m.forecast) === key(f.topic, f.seq))) return console.log(`forecast ${f.seq} on ${f.topic} already decided`);
  const accountId = process.env.HEDERA_AGENT_ACCOUNT_ID;
  const s = SAUCER.testnet;

  // Today's trades, and a trade for this forecast already on chain (then only its record is written).
  const since = Math.floor(Date.now() / 86_400_000) * 86_400;
  const txs = await (await fetch(`${mirror}/api/v1/transactions?account.id=${accountId}&transactiontype=CONTRACTCALL&timestamp=gte:${since}&limit=100`)).json();
  const mine = (txs.transactions ?? []).filter((t) => t.transaction_id.startsWith(`${accountId}-`) && t.result === "SUCCESS").map((t) => ({ ...t, memo: Buffer.from(t.memo_base64 ?? "", "base64").toString() }));
  const tradesToday = mine.filter((t) => t.memo.startsWith("morado forecast ")).length;
  const done = mine.find((t) => t.memo === memo(f.seq));

  const acct = await (await fetch(`${mirror}/api/v1/accounts/${accountId}`)).json();
  const tinybar = BigInt(acct.balance.balance);
  const usdcUnits = BigInt(acct.balance.tokens.find((t) => t.token_id === s.usdc)?.balance ?? 0);
  const balances = { hbar: Number(tinybar) / 1e8, usdc: Number(usdcUnits) / 1e6 };
  // Test USDC sent to the agent by another account since its last decision: recorded as funding, not profit.
  const lastDecision = record.filter((m) => m.type === "agent").at(-1)?.consensusTimestamp;
  const deposit = lastDecision ? await usdcDeposits(mirror, { accountId, usdc: s.usdc, after: lastDecision }) : undefined;
  // The agent on Hedera Agent Kit: a dry run builds and checks everything but returns bytes instead of executing.
  const client = dryRun ? Client.forTestnet() : clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY").client;
  // Pays the paid forecast feed (x402) as an Agent Kit tool: the policies see its quote and this window's spend first.
  const pay = ({ url }) => payAndFetch({ accountId: accountId.toString(), privateKey: x402Key(), url });
  const kit = agentKit(client, accountId, { dryRun, pay });
  const write = async (msg) => {
    console.log(msg);
    if (dryRun) return;
    const out = await kit.submit(topicId, msg);
    console.log(`agent decision for forecast ${f.seq} recorded on ${topicId} by the consensus plugin: ${out.raw.transactionId}`);
  };
  try {
    await decideAndAct();
  } finally {
    client.close();
  }

  // Buys this window's forecast from the paid feed and checks it against the sealed HCS message. Returns what goes on
  // HCS (x402) and the forecast to decide from: the feed's when it matches the record, otherwise the record's own.
  async function payFeed() {
    try {
      const prior = await paidSince(mirror, { payTo: X402.payTo, agentId: accountId.toString(), sinceTs: f.start });
      if (prior.length) return { x402: { tx: prior[0].tx, hbar: hbar(prior[0].amount) }, use: f };
      const q = await quote();
      const spent = prior.reduce((a, p) => a + p.amount, 0);
      const out = await kit.payFeed({ url: X402.feedUrl, amountTinybar: q.amount, asset: q.asset, payTo: q.payTo, expectedPayTo: X402.payTo, spentWindowTinybar: String(spent), windowCapTinybar: X402.windowCapTinybar });
      if (out.blocked) return { x402: { note: `not paid: ${out.blocked}`.slice(0, 200) }, use: f };
      if (out.dryRun) return { x402: { note: "dry run: the feed was not paid", hbar: hbar(q.amount) }, use: f };
      const bought = out.data?.markets?.hbar?.open;
      if (!matchesRecord(bought, f)) return { x402: { tx: out.tx, hbar: hbar(q.amount), note: "the feed did not match the HCS record; decided from HCS" }, use: f };
      return { x402: { tx: out.tx, hbar: hbar(q.amount) }, use: bought };
    } catch (e) {
      return { x402: { note: `not paid: ${String(e.message ?? e)}`.slice(0, 200) }, use: f };
    }
  }

  async function decideAndAct() {
  if (done) {
    // Traded before decisions were recorded: write the record from the chain, priced at the trade's own time.
    const ts = Number(done.consensus_timestamp.split(".")[0]);
    const priceUsd = await mainnetHbarUsd(ts);
    const detail = (await (await fetch(`${mirror}/api/v1/transactions/${done.transaction_id}`)).json()).transactions ?? [];
    const usdcIn = -detail.flatMap((t) => t.token_transfers ?? []).filter((t) => t.token_id === s.usdc && t.account === accountId).reduce((a, t) => a + t.amount, 0) / 1e6;
    const hbarNet = detail.flatMap((t) => t.transfers ?? []).filter((t) => t.account === accountId).reduce((a, t) => a + t.amount, 0) / 1e8;
    // The allowance for a USDC swap is its own transaction, sent just before it.
    const approvals = (await (await fetch(`${mirror}/api/v1/transactions?account.id=${accountId}&transactiontype=CRYPTOAPPROVEALLOWANCE&timestamp=gte:${ts - 120}&timestamp=lte:${done.consensus_timestamp}&limit=5`)).json()).transactions ?? [];
    const approveFee = approvals.filter((t) => t.transaction_id.startsWith(`${accountId}-`)).reduce((a, t) => a + t.charged_tx_fee, 0) / 1e8;
    const feeHbar = done.charged_tx_fee / 1e8 + approveFee;
    // Balances before the trade: today's balance minus what this trade (and its allowance) changed.
    const before = { hbar: Number((balances.hbar - hbarNet + approveFee).toFixed(8)), usdc: Number((balances.usdc + usdcIn).toFixed(6)) };
    return write(agentMessage({ forecastSeq: f.seq, action: usdcIn > 0 ? "buy_whbar" : "sell_whbar", priceUsd, balances: before, amountIn: usdcIn, tokenIn: "USDC", tradeUsd: usdcIn, feeHbar, feeUsd: feeHbar * priceUsd, tx: done.transaction_id, note: "recorded after the trade" }));
  }

  // Before deciding: buy this window's forecast from the paid feed, once. A payment already made this window (a rerun)
  // is reused, never paid twice. Any failure is recorded and the agent decides from the HCS record, the source of truth.
  const { x402, use } = await payFeed();
  const priceUsd = await mainnetHbarUsd();
  const tradable = tinybar > HBAR_RESERVE ? tinybar - HBAR_RESERVE : 0n;
  // HBAR is wrapped to WHBAR by the router, so the agent's HBAR (above the fee reserve) is its WHBAR side.
  const conf = confidenceOf(calibration, "hbar", "direction", use.direction);
  const d = conf?.low
    ? { action: "hold", reason: lowConfidenceReason(conf) }
    : decide({ seq: f.seq, direction: use.direction, strong: use.direction !== "neutral", band: use.band }, { usdc: balances.usdc, whbar: Number(tradable) / 1e8 }, tradesToday, undefined, sizeShare(conf));
  console.log(JSON.stringify({ forecast: { seq: f.seq, direction: f.direction, band: f.band }, tradesToday, balances, priceUsd, decision: d }));
  if (d.action === "hold") return write(agentMessage({ forecastSeq: f.seq, action: "hold", reason: d.reason, priceUsd, balances, x402, deposit }));

  const recipient = acct.evm_address ?? idToAddress(accountId);
  const router = idToAddress(s.swapRouter);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);
  let calls, payable = 0n, amountIn, tradeUsd, tokenIn, quoted, outMin;
  if (d.action === "sell_whbar") {
    amountIn = BigInt(Math.floor(d.spendWhbar * 1e8));
    const p = path(s.whbar, s.fee, s.usdc);
    quoted = await quoteExactInput(mirror, s.quoterV2, p, amountIn);
    outMin = minOut(quoted);
    calls = [encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [{ path: p, recipient, deadline, amountIn, amountOutMinimum: outMin }] }), encodeFunctionData({ abi: routerAbi, functionName: "refundETH" })];
    payable = amountIn;
    tokenIn = "HBAR";
    tradeUsd = (Number(amountIn) / 1e8) * priceUsd;
  } else {
    amountIn = BigInt(Math.floor(d.spendUsdc * 1e6));
    const p = path(s.usdc, s.fee, s.whbar);
    quoted = await quoteExactInput(mirror, s.quoterV2, p, amountIn);
    outMin = minOut(quoted);
    const out = outMin;
    // SaucerSwap "Swap tokens for HBAR (V2)": the router needs an allowance for the input token; the swap's
    // recipient is the router itself and unwrapWHBAR sends the HBAR on to the agent.
    calls = [encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [{ path: p, recipient: router, deadline, amountIn, amountOutMinimum: out }] }), encodeFunctionData({ abi: routerAbi, functionName: "unwrapWHBAR", args: [out, recipient] })];
    tokenIn = "USDC";
    tradeUsd = Number(amountIn) / 1e6;
  }
  const data = encodeFunctionData({ abi: routerAbi, functionName: "multicall", args: [calls] });

  // Gas limit from the mirror node's estimate plus 20% (Hedera charges the gas used, HIP-1249); expected fee from
  // the estimate at the network's gas price, plus the allowance transaction for a USDC trade.
  const est = await estimateGas(mirror, recipient, router, data, payable);
  const gasLimit = Math.ceil((est ?? FALLBACK_GAS) * 1.2);
  const gasPrice = await gasPriceTinybar(mirror);
  const feeHbar = ((est ?? FALLBACK_GAS) * gasPrice) / 1e8 + (tokenIn === "USDC" ? await approveFeeHbar(mirror) : 0);
  const feeUsd = feeHbar * priceUsd;
  console.log(JSON.stringify({ gasEstimate: est, gasLimit, gasPrice, feeHbar, feeUsd, tradeUsd }));
  const base = { forecastSeq: f.seq, sizeReason: d.sizeReason, x402, deposit, priceUsd, balances, amountIn: Number(amountIn) / (tokenIn === "USDC" ? 1e6 : 1e8), tokenIn, tradeUsd, feeHbar, feeUsd, gasLimit };
  // The swap tool, under the kit's policies: 25% of the balance, 6 trades a day, 1% slippage, 2% fee share.
  const out = await kit.swap({
    action: d.action,
    router: s.swapRouter,
    data,
    amountIn: amountIn.toString(),
    tokenIn,
    usdcTokenId: s.usdc,
    balanceIn: (tokenIn === "USDC" ? usdcUnits : tradable).toString(),
    quotedOut: quoted.toString(),
    amountOutMinimum: outMin.toString(),
    gasLimit,
    memo: d.memo,
    tradesToday,
    tradeUsd,
    feeUsd,
  });
  if (out.blocked) {
    console.log(`blocked by policy ${out.policy}: ${out.blocked}`);
    return write(agentMessage({ ...base, action: "skip", reason: out.blocked }));
  }
  if (dryRun) return console.log(`would ${d.action} ${base.amountIn} ${tokenIn}; the policies passed and the transactions were built, not sent`);
  const txId = out.raw.transactionId;
  console.log(`${d.action} ${base.amountIn} ${tokenIn} for forecast ${f.seq}: ${out.raw.status} ${txId}${out.allowance ? ` (allowance ${out.allowance.raw.transactionId})` : ""}`);
  await write(agentMessage({ ...base, action: d.action, tx: txId }));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...args] = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  if (cmd === "fee") await fee({ dryRun });
  else if (cmd === "trade") await trade({ dryRun });
  else throw new Error("usage: node agent/run.mjs fee|trade [--dry-run]");
}
