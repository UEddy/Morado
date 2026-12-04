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

// Written before the window starts.
export function forecastMessage({ market, windowStart, windowEnd, pressure, direction, band, answersHash, model, calibration }) {
  if (!(windowStart > Date.now() / 1000)) throw new Error("a forecast must be committed before its window starts");
  return encode({ v: SCHEMA, type: "forecast", market, start: windowStart, end: windowEnd, pressure, direction, band, answers: answersHash, model, calibration });
}

// Written after the window ends; `forecastSeq` is the sequence number of the forecast it scores.
export function scoreMessage({ market, forecastSeq, windowStart, windowEnd, outcome, actualDirection, actualBand, directionHit, bandHit }) {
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
  });
}

// Reads the whole record back from the mirror node (the only source the site and README use).
export async function readRecord(mirror, topicId) {
  const out = [];
  let next = `/api/v1/topics/${topicId}/messages?limit=100&order=asc`;
  while (next) {
    const res = await fetch(mirror + next);
    if (!res.ok) throw new Error(`${res.status} reading ${topicId}`);
    const page = await res.json();
    for (const m of page.messages) {
      let body;
      try {
        body = JSON.parse(Buffer.from(m.message, "base64").toString("utf8"));
      } catch {
        continue; // not a Morado message
      }
      out.push({ seq: m.sequence_number, consensusTimestamp: m.consensus_timestamp, ...body });
    }
    next = page.links?.next ?? null;
  }
  return out;
}
