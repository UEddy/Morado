import { test } from "node:test";
import assert from "node:assert/strict";
import { windowOutcome, bandThresholds, band, direction } from "../lib/market.mjs";

const start = 1_800_000_000;
const rows = [
  { ts: start - 10, side: "buy", usdc: 999, price: 100 },
  { ts: start + 60, side: "buy", usdc: 300, price: 101 },
  { ts: start + 900, side: "sell", usdc: 100, price: 99 },
  { ts: start + 6 * 3600, side: "buy", usdc: 50, price: 120 },
];

test("window outcome counts only swaps inside the window", () => {
  const o = windowOutcome(rows, start, start + 6 * 3600);
  assert.equal(o.swaps, 2);
  assert.equal(o.netFlowUsd, 200);
  assert.equal(o.volumeUsd, 400);
  assert.ok(Math.abs(o.return - (99 / 100 - 1)) < 1e-12);
  assert.ok(o.realizedVol > 0);
});

test("flat price has zero realized volatility", () => {
  const flat = [{ ts: start - 1, side: "buy", usdc: 1, price: 5 }, { ts: start + 100, side: "sell", usdc: 1, price: 5 }];
  assert.equal(windowOutcome(flat, start, start + 3600).realizedVol, 0);
});

test("bands come from training terciles", () => {
  const t = bandThresholds([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(band(1, t), "low");
  assert.equal(band(5, t), "normal");
  assert.equal(band(9, t), "high");
});

test("direction has a neutral zone", () => {
  assert.equal(direction(5, 100, 0.1), "neutral");
  assert.equal(direction(20, 100, 0.1), "buy");
  assert.equal(direction(-20, 100, 0.1), "sell");
  assert.equal(direction(0, 0, 0.1), "neutral");
});
