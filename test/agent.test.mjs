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
  // The quote that the policy refused on Dec 5 (forecast 25): rounding down put the minimum just under 99%.
  assert.equal(minOut(51_619_357n), 51_103_164n);
  assert.ok(minOut(51_619_357n) * 10000n >= 51_619_357n * 9900n);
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

test("confidence gating: below the training base rate is low, with the HCS reason text", async () => {
  const { confidenceOf, lowConfidenceReason } = await import("../lib/confidence.mjs");
  const { confidenceTable } = await import("../scripts/confidence.mjs");
  const t = confidenceTable(["buy", "sell", "neutral"], [{ called: "buy", actual: "buy" }, { called: "buy", actual: "sell" }, { called: "sell", actual: "buy" }], ["buy", "sell", "neutral", "buy"]);
  assert.equal(t.buy.base, 0.5);
  assert.equal(t.buy.confidence, Math.round(((1 + 3 * 0.5) / (2 + 3)) * 10000) / 10000);
  assert.equal(t.sell.confidence, Math.round(((0 + 3 * 0.25) / (1 + 3)) * 10000) / 10000);
  assert.equal(t.neutral.calls, 0);
  assert.equal(t.neutral.confidence, t.neutral.base);
  const cal = { confidence: { markets: { hbar: { direction: t } } } };
  const low = confidenceOf(cal, "hbar", "direction", "sell");
  assert.equal(low.low, true);
  assert.equal(lowConfidenceReason(low), "low confidence: 0.19 vs 0.25");
  assert.equal(confidenceOf(cal, "hbar", "direction", "neutral").low, false);
  assert.equal(confidenceOf(cal, "eth", "band", "high"), null);
});

test("the shipped confidence table comes from training windows only and leaves the calibration version alone", async () => {
  const { readFileSync } = await import("node:fs");
  const { createHash } = await import("node:crypto");
  const cal = JSON.parse(readFileSync(new URL("../data/calibration.json", import.meta.url), "utf8"));
  assert.equal(createHash("sha256").update(JSON.stringify(cal.markets)).digest("hex").slice(0, 12), cal.version);
  for (const m of ["eth", "hbar"]) {
    const c = cal.confidence.markets[m];
    assert.equal(c.twinTrainingWindows, 30);
    for (const part of ["direction", "band"]) for (const v of Object.values(c[part])) assert.ok(v.confidence > 0 && v.confidence < 1 && v.base > 0);
  }
});

test("confidence-weighted sizing: floor 10%, cap 25%, by how far confidence exceeds the base rate", async () => {
  const { sizeShare, SIZING } = await import("../agent/rule.mjs");
  const near = sizeShare({ value: 0.31, threshold: 0.3 });
  assert.ok(Math.abs(near.share - (0.1 + 0.15 * 0.05)) < 1e-9);
  assert.equal(sizeShare({ value: 0.3, threshold: 0.3 }).share, SIZING.floorShare);
  assert.equal(sizeShare({ value: 0.9, threshold: 0.3 }).share, 0.25);
  assert.equal(sizeShare({ value: 0.5, threshold: 0.3 }).share, 0.25);
  assert.ok(Math.abs(sizeShare({ value: 0.4, threshold: 0.3 }).share - (0.1 + 0.15 * 0.5)) < 1e-9);
  assert.match(sizeShare({ value: 0.409, threshold: 0.3632 }).reason, /^size \d+\.\d% of the balance .*confidence 0\.41 is 0\.05 above the 0\.36 base rate$/);
  assert.equal(sizeShare(null).share, 0.25);
  const d = decide({ seq: 1, direction: "buy", strong: true, band: "normal" }, { usdc: 100, whbar: 0 }, 0, undefined, sizeShare({ value: 0.4, threshold: 0.3 }));
  assert.equal(d.action, "buy_whbar");
  assert.ok(Math.abs(d.spendUsdc - 100 * 0.175) < 1e-9);
  assert.ok(d.sizeReason);
  // sizing can only lower the cap, never raise it
  assert.equal(decide({ seq: 1, direction: "buy", strong: true, band: "normal" }, { usdc: 100, whbar: 0 }, 0, undefined, { share: 0.9 }).spendUsdc, 25);
});

test("the agent decides from the paid feed only when it matches the sealed HCS forecast", async () => {
  const { matchesRecord } = await import("../agent/run.mjs");
  const f = { topic: "0.0.11734017", seq: "7", direction: "buy", band: "normal" };
  assert.equal(matchesRecord({ topic: "0.0.11734017", seq: 7, direction: "buy", band: "normal" }, f), true);
  assert.equal(matchesRecord({ topic: "0.0.11734017", seq: 9, direction: "buy", band: "normal" }, f), false);
  assert.equal(matchesRecord({ topic: "0.0.11734017", seq: 7, direction: "sell", band: "normal" }, f), false);
  assert.equal(matchesRecord(null, f), false);
});

test("a deposit is funding, not profit, and each feed payment is a cost", async () => {
  const { agentBook } = await import("../lib/agent-pnl.mjs");
  const msgs = [
    { type: "agent", action: "hold", priceUsd: 0.05, balances: { hbar: 1000, usdc: 10 }, x402: { tx: "0.0.1@1.1", hbar: 0.05 } },
    { type: "agent", action: "skip", priceUsd: 0.05, balances: { hbar: 999.95, usdc: 80 }, deposit: { usdc: 70, tx: ["0.0.2@2.2"] }, x402: { note: "not paid: x" } },
  ];
  const b = agentBook(msgs, 0.05);
  assert.equal(b.book.usdc, 80);
  assert.equal(b.start.usdc, 80);
  assert.equal(b.book.hbar, 999.95);
  assert.equal(b.feedHbar, 0.05);
  assert.ok(Math.abs(b.pnlUsd + 0.05 * 0.05) < 1e-12);
});

test("deposits count only test USDC sent in by other accounts", async () => {
  const { depositsFrom } = await import("../agent/run.mjs");
  const me = "0.0.11724667", usdc = "0.0.5449";
  const txs = [
    { transaction_id: "0.0.999-1-1", result: "SUCCESS", token_transfers: [{ token_id: usdc, account: me, amount: 70_000_000 }, { token_id: usdc, account: "0.0.999", amount: -70_000_000 }] },
    { transaction_id: `${me}-2-2`, result: "SUCCESS", token_transfers: [{ token_id: usdc, account: me, amount: 5_000_000 }] },
    { transaction_id: "0.0.9185802-3-3", result: "SUCCESS", transfers: [{ account: me, amount: -5_000_000 }], token_transfers: [] },
  ];
  assert.deepEqual(depositsFrom(txs, { accountId: me, usdc }), { usdc: 70, tx: ["0.0.999-1-1"] });
  assert.equal(depositsFrom(txs.slice(1), { accountId: me, usdc }), undefined);
});
