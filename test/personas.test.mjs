import { test } from "node:test";
import assert from "node:assert/strict";
import { personaKey } from "../lib/persona-keys.mjs";
import { forecastMessage, personaAnswerMessage } from "../ledger/messages.mjs";
import { TOPICS, key, topicFor, currentTopic } from "../ledger/topics.mjs";

const SEED = "11".repeat(32);

test("persona keys are deterministic, distinct per persona and need a 32 byte seed", () => {
  const a = personaKey(SEED, "hbar", "whale-buyer");
  assert.equal(a.toStringRaw(), personaKey(SEED, "hbar", "whale-buyer").toStringRaw());
  assert.notEqual(a.toStringRaw(), personaKey(SEED, "eth", "whale-buyer").toStringRaw());
  assert.notEqual(a.toStringRaw(), personaKey("22".repeat(32), "hbar", "whale-buyer").toStringRaw());
  assert.throws(() => personaKey("abc", "hbar", "x"));
  assert.throws(() => personaKey(undefined, "hbar", "x"));
});

test("a persona answer fits one HCS message even with a long reason", () => {
  const m = personaAnswerMessage({ market: "eth", windowStart: 1, id: 3, label: "dip-buyer", action: "buy", intensity: 0.4, reason: "x".repeat(5000) });
  assert.ok(Buffer.byteLength(m) <= 1024);
  const o = JSON.parse(m);
  assert.equal(o.type, "answer");
  assert.equal(o.persona, "dip-buyer");
  assert.equal(o.action, "buy");
});

test("a forecast cites persona answer sequence numbers only when it has them", () => {
  const base = { market: "hbar", windowStart: Date.now() / 1000 + 3600, windowEnd: Date.now() / 1000 + 25200, pressure: 0.1, strongShare: 0.2, direction: "up", band: "calm", answersHash: "a".repeat(64), answersSeq: 9, model: "m", calibration: 1 };
  assert.equal(JSON.parse(forecastMessage(base)).answerSeqs, undefined);
  const seqs = Array.from({ length: 32 }, (_, i) => 100000 + i);
  const m = forecastMessage({ ...base, answerSeqs: seqs });
  assert.ok(Buffer.byteLength(m) <= 1024);
  assert.deepEqual(JSON.parse(m).answerSeqs, seqs);
});

test("topics: joins are keyed by topic, and a window goes to the topic in force at its start", () => {
  assert.equal(key("0.0.1", "7"), key("0.0.1", 7));
  assert.notEqual(key("0.0.1", 7), key("0.0.2", 7));
  assert.equal(topicFor(0), TOPICS[0].id);
  assert.equal(topicFor(4e9), currentTopic());
});

test("every persona has a unique label to derive its key from", async () => {
  const { personaLabels } = await import("../lib/persona-keys.mjs");
  const { readFileSync } = await import("node:fs");
  let total = 0;
  for (const m of ["eth", "hbar"]) {
    const ids = JSON.parse(readFileSync(new URL(`../data/${m}/personas.json`, import.meta.url), "utf8")).personas.map((p) => p.id);
    const labels = personaLabels(m);
    const got = ids.map((id) => labels[id]);
    assert.ok(got.every(Boolean), `${m}: missing label`);
    assert.equal(new Set(got).size, got.length);
    total += got.length;
  }
  assert.equal(total, 32);
});
