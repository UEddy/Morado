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
