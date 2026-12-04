import { test } from "node:test";
import assert from "node:assert/strict";
import { pacificDay } from "../lib/gemini.mjs";

// Google's free-tier requests-per-day reset at midnight Pacific; the counter must roll over at the same moment.
test("usage day rolls over at midnight Pacific (08:00 UTC in winter, 07:00 UTC in summer)", () => {
  assert.equal(pacificDay(new Date("2026-12-05T07:59:59Z")), "2026-12-04");
  assert.equal(pacificDay(new Date("2026-12-05T08:00:00Z")), "2026-12-05");
  assert.equal(pacificDay(new Date("2026-07-05T06:59:59Z")), "2026-07-04");
  assert.equal(pacificDay(new Date("2026-07-05T07:00:00Z")), "2026-07-05");
});

test("one Pacific day holds the 11:25, 17:25, 23:25 and 05:25 UTC forecast runs and the 09:05 backtest batch", () => {
  const day = (iso) => pacificDay(new Date(iso));
  const runs = ["2026-12-05T09:05:00Z", "2026-12-05T11:25:00Z", "2026-12-05T17:25:00Z", "2026-12-05T23:25:00Z", "2026-12-06T05:25:00Z"];
  assert.deepEqual(new Set(runs.map(day)), new Set(["2026-12-05"]));
  assert.equal(day("2026-12-06T09:05:00Z"), "2026-12-06");
});
