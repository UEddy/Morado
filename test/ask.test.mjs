import { test } from "node:test";
import assert from "node:assert/strict";
import { askMessage, pacificDayStart, presetSeals } from "../ledger/ask.mjs";

const base = { market: "eth", question: "ETH drops 5%", at: 1, asOf: 1, contextSeq: 7, model: "m", direction: "sell", band: "high", pressure: -0.1, strongShare: 0.2, answers: [{ id: "a", action: "sell", intensity: 0.5, reason: "r" }] };

test("an Ask message names its kind first, so a cap check can read it from the first chunk", () => {
  assert.ok(askMessage({ kind: "free", ...base }).startsWith('{"type":"ask","kind":"free"'));
  const p = JSON.parse(askMessage({ kind: "preset", preset: "eth-drop", generatedAt: 5, ...base }));
  assert.equal(p.preset, "eth-drop");
  assert.deepEqual(p.answers, [["a", "sell", 0.5, "r"]]);
  assert.throws(() => askMessage({ kind: "other", ...base }));
});

test("the Pacific day starts at midnight in Los Angeles, standard and daylight time", () => {
  assert.equal(pacificDayStart(Date.parse("2026-12-04T16:00:00Z")), Date.parse("2026-12-04T08:00:00Z") / 1000);
  assert.equal(pacificDayStart(Date.parse("2026-12-04T07:59:00Z")), Date.parse("2026-12-03T08:00:00Z") / 1000);
  assert.equal(pacificDayStart(Date.parse("2026-07-01T12:00:00Z")), Date.parse("2026-07-01T07:00:00Z") / 1000);
});

test("preset seals match one generation only, first seal wins", () => {
  const rec = [
    { seq: 1, kind: "preset", preset: "eth-drop", generatedAt: 4 },
    { seq: 2, kind: "preset", preset: "eth-drop", generatedAt: 5 },
    { seq: 3, kind: "preset", preset: "eth-drop", generatedAt: 5 },
    { seq: 4, kind: "free" },
  ];
  assert.deepEqual(Object.fromEntries(Object.entries(presetSeals(rec, 5)).map(([k, v]) => [k, v.seq])), { "eth-drop": 2 });
});
