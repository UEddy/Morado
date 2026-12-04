import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, minOut } from "../agent/rule.mjs";
import { feeForBand } from "../lib/fees.mjs";

const bal = { usdc: 100, whbar: 1000 };

test("strong buy, band not high: buys with 25% of USDC and names the forecast", () => {
  const d = decide({ seq: 9, direction: "buy", strong: true, band: "normal" }, bal, 0);
  assert.equal(d.action, "buy_whbar");
  assert.equal(d.spendUsdc, 25);
  assert.equal(d.memo, "morado forecast 9");
});

test("strong buy in a high band holds", () => {
  assert.equal(decide({ seq: 1, direction: "buy", strong: true, band: "high" }, bal, 0).action, "hold");
});

test("strong sell sells 25% of WHBAR, any band", () => {
  const d = decide({ seq: 2, direction: "sell", strong: true, band: "high" }, bal, 0);
  assert.equal(d.action, "sell_whbar");
  assert.equal(d.spendWhbar, 250);
});

test("weak or neutral holds; daily limit holds", () => {
  assert.equal(decide({ seq: 3, direction: "buy", strong: false, band: "low" }, bal, 0).action, "hold");
  assert.equal(decide({ seq: 3, direction: "neutral", strong: true, band: "low" }, bal, 0).action, "hold");
  assert.equal(decide({ seq: 3, direction: "sell", strong: true, band: "low" }, bal, 6).action, "hold");
});

test("minimum output allows at most 1% slippage", () => {
  assert.equal(minOut(1_000_000n), 990_000n);
});

test("band fees match the plan", () => {
  assert.deepEqual(["low", "normal", "high"].map(feeForBand), [500, 3000, 10000]);
  assert.throws(() => feeForBand("extreme"));
});

test("openForecasts picks the forecast whose window contains now", async () => {
  const { openForecasts } = await import("../agent/run.mjs");
  const rec = [
    { seq: 3, type: "forecast", market: "eth", start: 0, end: 100 },
    { seq: 4, type: "answers", market: "eth", start: 100 },
    { seq: 5, type: "forecast", market: "eth", start: 100, end: 200 },
    { seq: 8, type: "forecast", market: "hbar", start: 200, end: 300 },
  ];
  const o = openForecasts(rec, 150);
  assert.equal(o.eth.seq, 5);
  assert.equal(o.hbar, undefined);
});

test("a trade whose expected fee is above 2% of its size is skipped with the reason", async () => {
  const { feeCheck } = await import("../agent/rule.mjs");
  const buy = { action: "buy_whbar", spendUsdc: 2.87, memo: "morado forecast 8" };
  const skip = feeCheck(buy, { tradeUsd: 2.87, feeUsd: 0.126 });
  assert.equal(skip.action, "skip");
  assert.match(skip.reason, /4\.4% of a \$2\.87 trade, above the 2% limit/);
  assert.equal(feeCheck(buy, { tradeUsd: 12, feeUsd: 0.08 }).action, "buy_whbar");
  assert.equal(feeCheck({ action: "hold", reason: "x" }, { tradeUsd: 0, feeUsd: 1 }).action, "hold");
});

test("the agent's book is valued at mainnet prices, against holding", async () => {
  const { agentBook } = await import("../lib/agent-pnl.mjs");
  const msgs = [
    { type: "agent", action: "buy_whbar", priceUsd: 0.05, balances: { hbar: 1000, usdc: 10 }, amountIn: 2, feeHbar: 2, feeUsd: 0.1 },
    { type: "agent", action: "skip", priceUsd: 0.05, balances: { hbar: 1038, usdc: 8 } },
  ];
  const b = agentBook(msgs, 0.06);
  // 2 USDC less 0.15% (1.997) buys 39.94 HBAR at $0.05; less 2 HBAR of fees: 1037.94 HBAR, 8 USDC.
  assert.equal(b.book.hbar, 1037.94);
  assert.equal(b.book.usdc, 8);
  assert.equal(b.traded, 1);
  assert.equal(b.skipped, 1);
  assert.ok(Math.abs(b.pnlUsd - (8 + 1037.94 * 0.06 - (10 + 1000 * 0.06))) < 1e-9);
});
