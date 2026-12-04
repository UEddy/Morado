import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@hiero-ledger/sdk";
import { agentKit, guardrails } from "../agent/kit.mjs";
import { feeCheck } from "../agent/rule.mjs";

const ok = {
  action: "sell_whbar",
  router: "0.0.1414040",
  data: "0xac9650d8",
  amountIn: "2500000000",
  tokenIn: "HBAR",
  usdcTokenId: "0.0.5449",
  balanceIn: "10000000000",
  quotedOut: "1000000",
  amountOutMinimum: "990000",
  gasLimit: 1_000_000,
  memo: "morado forecast 42",
  tradesToday: 2,
  tradeUsd: 1.2,
  feeUsd: 0.01,
};
const blockedBy = (p) => guardrails().map((g) => [g.name, g.check(p)]).filter(([, r]) => r);

test("every guardrail passes a trade inside the limits", () => {
  assert.deepEqual(blockedBy(ok), []);
});

test("each guardrail blocks its own limit", () => {
  assert.equal(blockedBy({ ...ok, amountIn: "2500000001" })[0][0], "Max share per trade");
  assert.equal(blockedBy({ ...ok, tradesToday: 6 })[0][0], "Max trades per day");
  assert.equal(blockedBy({ ...ok, amountOutMinimum: "989999" })[0][0], "Max slippage");
  assert.equal(blockedBy({ ...ok, feeUsd: 0.05 })[0][0], "Max fee share");
});

test("the fee policy's reason is the rule's own wording, so the HCS record is unchanged", () => {
  const [, reason] = blockedBy({ ...ok, feeUsd: 0.05 })[0];
  assert.equal(reason, feeCheck({ action: "sell_whbar" }, { tradeUsd: 1.2, feeUsd: 0.05 }).reason);
});

test("the kit stops a blocked swap before building it, and builds an allowed one (dry run, nothing sent)", async () => {
  const client = Client.forTestnet();
  try {
    const kit = agentKit(client, "0.0.11724667", { dryRun: true });
    const blocked = await kit.swap({ ...ok, feeUsd: 0.05 });
    assert.equal(blocked.policy, "Max fee share");
    assert.match(blocked.blocked, /above the 2% limit/);
    const built = await kit.swap({ ...ok, action: "buy_whbar", tokenIn: "USDC", amountIn: "250000", balanceIn: "1000000" });
    assert.ok(!built.blocked);
    assert.ok(built.allowance, "a USDC swap approves the router first");
    const msg = await kit.submit("0.0.11726504", JSON.stringify({ type: "test" }));
    assert.notEqual(msg.raw?.status, "ERROR");
  } finally {
    client.close();
  }
});

const payArgs = { url: "https://example.test/api/forecast/latest", amountTinybar: "5000000", asset: "0.0.0", payTo: "0.0.11733975", expectedPayTo: "0.0.11733975", spentWindowTinybar: "0", windowCapTinybar: "15000000" };

test("the feed payment is a kit tool under a per-window spend cap and a payee and asset policy", async () => {
  const client = Client.forTestnet();
  try {
    const paid = [];
    const kit = agentKit(client, "0.0.11724667", { pay: async (p) => (paid.push(p), { tx: "0.0.9185802@1796420000.1", data: { markets: {} } }) });
    const ok1 = await kit.payFeed(payArgs);
    assert.equal(ok1.tx, "0.0.9185802@1796420000.1");
    assert.equal(paid.length, 1);
    // exactly at the cap is allowed, one tinybar over is not
    assert.equal((await kit.payFeed({ ...payArgs, spentWindowTinybar: "10000000" })).tx, "0.0.9185802@1796420000.1");
    const over = await kit.payFeed({ ...payArgs, spentWindowTinybar: "10000001" });
    assert.equal(over.policy, "Max x402 spend per window");
    assert.match(over.blocked, /cap/);
    const dear = await kit.payFeed({ ...payArgs, amountTinybar: "15000001" });
    assert.equal(dear.policy, "Max x402 spend per window");
    assert.equal((await kit.payFeed({ ...payArgs, payTo: "0.0.1234" })).policy, "x402 payee and asset");
    assert.equal((await kit.payFeed({ ...payArgs, asset: "0.0.6001" })).policy, "x402 payee and asset");
    assert.equal(paid.length, 2, "a blocked payment is never sent");
  } finally {
    client.close();
  }
});

test("a dry run builds and checks the feed payment but does not pay", async () => {
  const client = Client.forTestnet();
  try {
    let called = 0;
    const kit = agentKit(client, "0.0.11724667", { dryRun: true, pay: async () => (called++, { tx: "x" }) });
    const out = await kit.payFeed(payArgs);
    assert.equal(out.dryRun, true);
    assert.equal(called, 0);
  } finally {
    client.close();
  }
});

test("the feed quote is read from the 402 answer, and earlier payments from the mirror node", async () => {
  const { quote, paidSince } = await import("../agent/x402.mjs");
  const required = { accepts: [{ scheme: "exact", network: "hedera:testnet", amount: "5000000", asset: "0.0.0", payTo: "0.0.11733975" }] };
  const res = (status, headers, body) => ({ status, headers: { get: (h) => headers[h] ?? null }, json: async () => body });
  const viaHeader = await quote("u", async () => res(402, { "payment-required": Buffer.from(JSON.stringify(required)).toString("base64") }, {}));
  assert.deepEqual(viaHeader, { amount: "5000000", asset: "0.0.0", payTo: "0.0.11733975", network: "hedera:testnet" });
  assert.equal((await quote("u", async () => res(402, {}, required))).amount, "5000000");
  await assert.rejects(quote("u", async () => res(200, {}, {})), /not a 402/);
  const tx = (id, name, result, transfers) => ({ transaction_id: id, name, result, transfers });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      transactions: [
        tx("a", "CRYPTOTRANSFER", "SUCCESS", [{ account: "0.0.11724667", amount: -5000000 }, { account: "0.0.11733975", amount: 5000000 }, { account: "0.0.9185802", amount: -1000 }]),
        tx("b", "CRYPTOTRANSFER", "SUCCESS", [{ account: "0.0.77", amount: -5000000 }, { account: "0.0.11733975", amount: 5000000 }]), // someone else
        tx("c", "CRYPTOTRANSFER", "INSUFFICIENT_PAYER_BALANCE", [{ account: "0.0.11724667", amount: -5000000 }, { account: "0.0.11733975", amount: 5000000 }]),
        tx("d", "CRYPTOTRANSFER", "SUCCESS", [{ account: "0.0.11733975", amount: -100 }]), // the payee spending
      ],
    }),
  });
  try {
    assert.deepEqual(await paidSince("m", { payTo: "0.0.11733975", agentId: "0.0.11724667", sinceTs: 1 }), [{ tx: "a", amount: 5000000 }]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
