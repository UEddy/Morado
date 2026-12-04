import { test } from "node:test";
import assert from "node:assert/strict";
import { answersHash, forecastMessage, scoreMessage } from "../ledger/messages.mjs";

const future = Math.floor(Date.now() / 1000) + 3600;

test("answers hash ignores order", () => {
  const a = [{ id: "p01", action: "buy", intensity: 0.5 }, { id: "p02", action: "hold", intensity: 0 }];
  assert.equal(answersHash(a), answersHash([...a].reverse()));
});

test("forecast must be written before its window", () => {
  const base = { market: "eth", windowEnd: future + 21600, pressure: 0.1, direction: "buy", band: "high", answersHash: "sha256:x", model: "m", calibration: "c1" };
  assert.throws(() => forecastMessage({ ...base, windowStart: Math.floor(Date.now() / 1000) - 1 }));
  const s = forecastMessage({ ...base, windowStart: future });
  assert.ok(Buffer.byteLength(s) <= 1024);
  assert.equal(JSON.parse(s).type, "forecast");
});

test("score message fits one HCS chunk", () => {
  const s = scoreMessage({
    market: "hbar", forecastSeq: 12, windowStart: future, windowEnd: future + 21600,
    outcome: { netFlowUsd: -1234.6, volumeUsd: 99999.4, realizedVol: 0.0123456789 },
    actualDirection: "sell", actualBand: "normal", directionHit: true, bandHit: false,
  });
  assert.ok(Buffer.byteLength(s) <= 1024);
  assert.equal(JSON.parse(s).netFlowUsd, -1235);
});
