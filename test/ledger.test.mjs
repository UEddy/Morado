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

test("input hashes: a dataset hash is the sha256 of its sha256sum listing, and the message fits one HCS message", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { createHash } = await import("node:crypto");
  const { datasetHash, inputHashes } = await import("../lib/input-hashes.mjs");
  const { inputsMessage } = await import("../ledger/messages.mjs");
  const dir = mkdtempSync(`${tmpdir()}/swaps-`);
  writeFileSync(`${dir}/2026-01-02.csv.gz`, "b");
  writeFileSync(`${dir}/2026-01-01.csv.gz`, "a");
  writeFileSync(`${dir}/notes.txt`, "ignored");
  const h = (x) => createHash("sha256").update(x).digest("hex");
  const d = datasetHash(dir);
  assert.equal(d.files, 2);
  assert.equal(d.from, "2026-01-01");
  assert.equal(d.to, "2026-01-02");
  assert.equal(d.sha256, h(`${h("a")}  2026-01-01.csv.gz\n${h("b")}  2026-01-02.csv.gz\n`));
  const root = new URL("../", import.meta.url).pathname;
  const hashes = inputHashes(root);
  assert.equal(hashes.swaps.eth.files, 120);
  assert.equal(Object.keys(hashes.cards).length, 4);
  const msg = inputsMessage({ commit: "a".repeat(40), repo: "UEddy/Morado", hashes });
  assert.ok(Buffer.byteLength(msg) <= 1024);
  assert.equal(JSON.parse(msg).type, "inputs");
  assert.throws(() => inputsMessage({ commit: "abc", repo: "x", hashes }));
});

test("an agent message with the x402 payment stays inside one HCS message, even for a full trade record", async () => {
  const { agentMessage } = await import("../ledger/messages.mjs");
  const m = agentMessage({
    forecastSeq: 1234,
    action: "sell_whbar",
    sizeReason: "size 13.4% of the balance (floor 10%, cap 25%): confidence 0.41 is 0.05 above the 0.36 base rate",
    x402: { tx: "0.0.9185802@1796420000.123456789", hbar: 0.05 },
    priceUsd: 0.047022,
    balances: { hbar: 987.51985286, usdc: 8.603346 },
    amountIn: 123.45678901,
    tokenIn: "HBAR",
    tradeUsd: 5.8,
    feeHbar: 1.234567,
    feeUsd: 0.058,
    gasLimit: 1_100_000,
    tx: "0.0.11724667@1796409637.685424864",
    note: "recorded after the trade",
  });
  assert.ok(Buffer.byteLength(m) <= 1024);
  assert.equal(JSON.parse(m).x402.tx, "0.0.9185802@1796420000.123456789");
  assert.match(JSON.stringify(JSON.parse(agentMessage({ forecastSeq: 1, action: "hold", reason: "x", priceUsd: 1, balances: { hbar: 1, usdc: 1 }, x402: { note: "not paid: the feed answered 500, not a 402 quote" } })).x402), /not paid/);
});
