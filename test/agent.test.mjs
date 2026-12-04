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
