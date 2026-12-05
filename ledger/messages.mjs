// HCS message formats for the public forecast record (plan 5.3). Each message stays under the
// 1,024-byte single-chunk limit so it is one consensus message with one sequence number.
import { createHash } from "node:crypto";

export const SCHEMA = 1;
const MAX_BYTES = 1024;

export function answersHash(answers) {
  const canonical = JSON.stringify([...answers].sort((a, b) => (a.id < b.id ? -1 : 1)).map((a) => [a.id, a.action, a.intensity]));
  return "sha256:" + createHash("sha256").update(canonical).digest("hex");
}

function encode(obj) {
  const s = JSON.stringify(obj);
  if (Buffer.byteLength(s) > MAX_BYTES) throw new Error(`HCS message is ${Buffer.byteLength(s)} bytes`);
  return s;
}

// Written before the window starts: every persona's answer with its reason and the context it saw.
// May span several HCS chunks; the forecast message carries its hash and sequence number.
export function answersMessage({ market, windowStart, asOf, context, model, modelVersion, answers }) {
  return JSON.stringify({ v: SCHEMA, type: "answers", market, start: windowStart, asOf, context, model, modelVersion, answers: answers.map((a) => [a.id, a.action, a.intensity, a.reason]) });
}

// One persona's own answer, submitted and paid for by that persona's Hedera account, before the window starts.
export function personaAnswerMessage({ market, windowStart, id, label, action, intensity, reason }) {
  const base = { v: SCHEMA, type: "answer", market, start: windowStart, persona: label, id, action, intensity };
  const room = MAX_BYTES - Buffer.byteLength(JSON.stringify({ ...base, reason: "" }));
  let r = String(reason ?? "");
  while (Buffer.byteLength(r) > room) r = r.slice(0, -1);
  return encode({ ...base, reason: r });
}

// Written before the window starts. `answerSeqs` (optional): the sequence numbers of the personas' own answer
// messages on the same topic, in persona order; `answers` is the hash of the same answers.
export function forecastMessage({ market, windowStart, windowEnd, pressure, strongShare, direction, band, answersHash, answersSeq, answerSeqs, model, calibration }) {
  if (!(windowStart > Date.now() / 1000)) throw new Error("a forecast must be committed before its window starts");
  return encode({ v: SCHEMA, type: "forecast", market, start: windowStart, end: windowEnd, pressure, strong: strongShare, direction, band, answers: answersHash, answersSeq, ...(answerSeqs?.length ? { answerSeqs } : {}), model, calibration });
}

// Written after the window ends; `forecastSeq` is the sequence number of the forecast it scores.
// `baselines` (optional): persistence and momentum for the same window, as [direction, band] pairs.
export function scoreMessage({ market, forecastSeq, windowStart, windowEnd, outcome, actualDirection, actualBand, directionHit, bandHit, onTime, baselines }) {
  return encode({
    v: SCHEMA,
    type: "score",
    market,
    forecast: forecastSeq,
    start: windowStart,
    end: windowEnd,
    netFlowUsd: Math.round(outcome.netFlowUsd),
    volumeUsd: Math.round(outcome.volumeUsd),
    realizedVol: Number(outcome.realizedVol.toFixed(6)),
    direction: actualDirection,
    band: actualBand,
    directionHit,
    bandHit,
    onTime,
    ...(baselines ? { baselines: Object.fromEntries(Object.entries(baselines).map(([k, v]) => [k, [v.direction, v.band]])) } : {}),
  });
}

// The agent's decision for one forecast, written once per HBAR forecast window: a trade (with its Hedera
// transaction ID), a hold, or a skip with its reason. Executed on testnet; valued at the mainnet pool price.
export function agentMessage({ forecastSeq, action, reason, priceUsd, balances, amountIn, tokenIn, tradeUsd, feeHbar, feeUsd, gasLimit, tx, note, sizeReason, x402, deposit }) {
  return encode({
    v: SCHEMA,
    type: "agent",
    market: "hbar",
    forecast: forecastSeq,
    action,
    ...(reason ? { reason } : {}),
    ...(sizeReason ? { sizeReason } : {}),
    // The paid forecast feed (x402): the payment's transaction ID and HBAR, or why it was not paid.
    ...(x402 ? { x402 } : {}),
    // Test USDC sent to the agent since its last decision (funding, not profit): amount and transaction IDs.
    ...(deposit ? { deposit } : {}),
    priceUsd: Number(priceUsd.toFixed(6)),
    pricedAt: "mainnet SaucerSwap V2 WHBAR/USDC 0.15%",
    balances,
    ...(amountIn !== undefined ? { amountIn, tokenIn, tradeUsd: Number(tradeUsd.toFixed(4)) } : {}),
    ...(feeHbar !== undefined ? { feeHbar: Number(feeHbar.toFixed(6)), feeUsd: Number(feeUsd.toFixed(4)) } : {}),
    ...(gasLimit ? { gasLimit } : {}),
    ...(tx ? { tx } : {}),
    ...(note ? { note } : {}),
  });
}

// The input hashes (lib/input-hashes.mjs) with the commit they were computed from: one message, posted once.
export function inputsMessage({ commit, repo, hashes }) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("commit must be a full 40 character SHA-1");
  return encode({ v: SCHEMA, type: "inputs", repo, commit, swaps: hashes.swaps, cards: hashes.cards });
}

// Joins the chunks of one HCS message (mirror rows carry chunk_info) and parses Morado's JSON.
// A message's sequence number and consensus time are its first chunk's.
export function assemble(rows) {
  const out = [];
  const parts = new Map();
  for (let m of rows) {
    const info = m.chunk_info;
    let text;
    if (info && info.total > 1) {
      const id = JSON.stringify(info.initial_transaction_id);
      const p = parts.get(id) ?? { chunks: [], first: null };
      p.chunks[info.number - 1] = Buffer.from(m.message, "base64");
      if (info.number === 1) p.first = m;
      parts.set(id, p);
      if (p.chunks.filter(Boolean).length < info.total || !p.first) continue;
      parts.delete(id);
      text = Buffer.concat(p.chunks).toString("utf8");
      m = p.first;
    } else text = Buffer.from(m.message, "base64").toString("utf8");
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      continue; // not a Morado message
    }
    if (!body || typeof body !== "object" || !body.type) continue;
    out.push({ seq: m.sequence_number, consensusTimestamp: m.consensus_timestamp, ...body });
  }
  return out.sort((a, b) => a.seq - b.seq);
}

// Reads the whole record back from the mirror node (the only source the site and README use).
export async function readRecord(mirror, topicId) {
  const rows = [];
  let next = `/api/v1/topics/${topicId}/messages?limit=100&order=asc`;
  while (next) {
    const res = await fetch(mirror + next);
    if (!res.ok) throw new Error(`${res.status} reading ${topicId}`);
    const page = await res.json();
    rows.push(...page.messages);
    next = page.links?.next ?? null;
  }
  return assemble(rows);
}
