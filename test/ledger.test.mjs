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

test("chunked HCS messages are joined and non-Morado messages skipped", async () => {
  const { assemble } = await import("../ledger/messages.mjs");
  const text = JSON.stringify({ type: "answers", answers: "x".repeat(1500) });
  const b = Buffer.from(text);
  const id = { account_id: "0.0.1", nonce: 0, scheduled: false, transaction_valid_start: "1.1" };
  const rows = [
    { sequence_number: 1, consensus_timestamp: "10.0", message: Buffer.from(JSON.stringify({ type: "m0-test" })).toString("base64") },
    { sequence_number: 2, consensus_timestamp: "11.0", message: Buffer.from("not json").toString("base64") },
    { sequence_number: 3, consensus_timestamp: "12.0", message: b.subarray(0, 1024).toString("base64"), chunk_info: { initial_transaction_id: id, number: 1, total: 2 } },
    { sequence_number: 4, consensus_timestamp: "13.0", message: b.subarray(1024).toString("base64"), chunk_info: { initial_transaction_id: id, number: 2, total: 2 } },
  ];
  const out = assemble(rows);
  assert.deepEqual(out.map((m) => [m.seq, m.type]), [[1, "m0-test"], [3, "answers"]]);
  assert.equal(out[1].answers.length, 1500);
  assert.equal(out[1].consensusTimestamp, "12.0");
});

test("score message carries the live baselines and still fits one chunk", async () => {
  const { baselines } = await import("../twin/live.mjs");
  const cal = { actualDirection: [-0.03, 0.03], actualBand: [0.009, 0.0146] };
  const b = baselines({ flowShare: -0.05, realizedVol: 0.02, return: 0.006 }, cal, [-0.004, 0.004]);
  assert.deepEqual(b, { persistence: { direction: "sell", band: "high" }, momentum: { direction: "buy", band: "high" } });
  const s = scoreMessage({
    market: "eth", forecastSeq: 5, windowStart: future, windowEnd: future + 21600,
    outcome: { netFlowUsd: 1, volumeUsd: 2, realizedVol: 0.01 },
    actualDirection: "sell", actualBand: "normal", directionHit: true, bandHit: false, onTime: true, baselines: b,
  });
  assert.ok(Buffer.byteLength(s) <= 1024);
  assert.deepEqual(JSON.parse(s).baselines, { persistence: ["sell", "high"], momentum: ["buy", "high"] });
});
