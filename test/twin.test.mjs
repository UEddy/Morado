import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, classifyBand, classifyDirection, closeAt, context, outcome, prompt, terciles } from "../twin/core.mjs";

const personas = [
  { id: "p01", volumeShare: 0.6, stats: {} },
  { id: "p02", volumeShare: 0.3, stats: {} },
  { id: "p03", volumeShare: 0.1, stats: {} },
];

test("pressure is volume-weighted direction times intensity", () => {
  const r = aggregate(personas, [
    { persona: "p01", action: "buy", intensity: 0.5 },
    { persona: "p02", action: "sell", intensity: 1 },
    { persona: "p03", action: "hold", intensity: 0.9 },
  ]);
  assert.ok(Math.abs(r.pressure - (0.3 - 0.3)) < 1e-12);
  assert.ok(Math.abs(r.strongShare - 0.3) < 1e-12); // only p02 acts strongly; holding is not acting
  assert.ok(Math.abs(r.coverage - 1) < 1e-12);
});

test("intensity is clamped to [0, 1]", () => {
  const r = aggregate(personas.slice(0, 1), [{ persona: "p01", action: "buy", intensity: 7 }]);
  assert.equal(r.pressure, 0.6);
});

test("classification uses the given thresholds", () => {
  assert.equal(classifyDirection(-0.2, [-0.1, 0.1]), "sell");
  assert.equal(classifyDirection(0.05, [-0.1, 0.1]), "neutral");
  assert.equal(classifyDirection(0.2, [-0.1, 0.1]), "buy");
  assert.equal(classifyDirection(0, [0, 0]), "neutral");
  assert.equal(classifyBand(1, [2, 3]), "low");
  assert.equal(classifyBand(2.5, [2, 3]), "normal");
  assert.equal(classifyBand(4, [2, 3]), "high");
  assert.deepEqual(terciles([1, 2, 3, 4, 5, 6]), [3, 5]);
});

const t0 = 1_800_000_000 - (1_800_000_000 % 300);
const bars = Array.from({ length: 12 * 30 }, (_, i) => ({ t: t0 + i * 300, close: 100 + i, buy_usd: 10, sell_usd: i % 2 ? 5 : 0, n: 1, max_trade_usd: i }));

test("close at t uses only bars that have ended", () => {
  assert.equal(closeAt(bars, t0 + 300), 100);
  assert.equal(closeAt(bars, t0 + 299), null);
});

test("context and outcome never look across the window start", () => {
  const t = t0 + 24 * 3600;
  const c = context(bars, t);
  assert.equal(c.price, closeAt(bars, t));
  assert.ok(c.largestTrades6hUsd.every((x) => x < (t - t0) / 300));
  const o = outcome(bars, t);
  assert.ok(o.volumeUsd > 0 && o.realizedVol >= 0);
});

test("prompt only carries the requested markets", () => {
  const crowds = { eth: { name: "ETH", personas: [] }, hbar: { name: "HBAR", personas: [] } };
  const p = prompt(crowds, [{ key: "eth-1", market: "eth", ctx: { return1h: 0, return6h: 0, return24h: 0, volume24hVs7dAvg: 1, netFlow6hShareOfVolume: 0, largestTrades6hUsd: [] } }]);
  assert.ok(p.includes("Personas for eth") && !p.includes("Personas for hbar"));
});

test("live windows start on the next 6-hour boundary", async () => {
  const { nextWindow, classify } = await import("../twin/live.mjs");
  const t = Date.parse("2026-12-04T17:25:00Z") / 1000;
  assert.equal(nextWindow(t).start, Date.parse("2026-12-04T18:00:00Z") / 1000);
  assert.equal(nextWindow(Date.parse("2026-12-04T18:00:00Z") / 1000).start, Date.parse("2026-12-05T00:00:00Z") / 1000);
  const cal = { twin: { center: 0.3, direction: [-0.05, 0.05], band: [0.1, 0.5] } };
  assert.deepEqual(classify({ pressure: 0.4, strongShare: 0.6 }, cal), { direction: "buy", band: "high" });
  assert.deepEqual(classify({ pressure: 0.3, strongShare: 0.2 }, cal), { direction: "neutral", band: "normal" });
});

test("forecast waits for an up-to-date mirror node before reading the record", async () => {
  const { mirrorCaughtUp } = await import("../twin/live.mjs");
  const now = Date.now() / 1000;
  const reply = (lag) => async () => ({ json: async () => ({ blocks: [{ timestamp: { to: `${Math.floor(now - lag)}.000000001` } }] }) });
  assert.ok((await mirrorCaughtUp("m", { fetchFn: reply(5) })) < 60);
  let calls = 0;
  const lagging = async (...a) => (++calls < 3 ? reply(300)(...a) : reply(2)(...a));
  assert.ok((await mirrorCaughtUp("m", { fetchFn: lagging, sleep: async () => {} })) < 60);
  assert.equal(calls, 3);
  await assert.rejects(mirrorCaughtUp("m", { fetchFn: reply(600), maxWaitMs: 0, sleep: async () => {} }), /behind/);
});
