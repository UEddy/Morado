// The paid forecast feed, paywalled with x402 (v2, scheme "exact"): 0.05 HBAR a call on hedera:testnet, settled
// through the x402.org facilitator. Without a valid payment the route answers 402 with the price; with one, it returns
// per market the forecast for the window open now and the next one already sealed, each with its calibrated
// confidence and where it is sealed on Hedera. The sealed record itself stays free to read on the mirror node and
// /record, so anyone can check what the feed sells: the feed is one call instead of a mirror-node reader.
import { NextResponse } from "next/server";
import { withX402 } from "@x402/next";
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { X402 } from "../../../../../ledger/x402-config.mjs";
import { MIRROR, hashscanMessage } from "../../../../lib/record";
import { readAll } from "../../../../../ledger/topics.mjs";
import calibration from "../../../../../data/calibration.json";
import { confidenceOf } from "../../../../../lib/confidence.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: process.env.X402_FACILITATOR_URL ?? X402.facilitator })).register(X402.network, new ExactHederaScheme());

const view = (m, f) =>
  f && {
    seq: Number(f.seq),
    topic: f.topic,
    window: { start: f.start, end: f.end },
    direction: f.direction,
    band: f.band,
    pressure: f.pressure,
    strong: f.strong,
    confidence: {
      direction: confidenceOf(calibration, m, "direction", f.direction),
      band: confidenceOf(calibration, m, "band", f.band),
    },
    answers: f.answers,
    answerSeqs: f.answerSeqs ?? null,
    sealedAt: f.consensusTimestamp,
    hashscan: hashscanMessage(f.consensusTimestamp, f.topic),
  };

async function handler() {
  let record;
  try {
    record = await readAll(MIRROR);
  } catch {
    return NextResponse.json({ error: "the Hedera mirror node did not answer" }, { status: 503 });
  }
  const now = Date.now() / 1000;
  const markets = {};
  for (const m of ["eth", "hbar"]) {
    const fs = record.filter((x) => x.type === "forecast" && x.market === m);
    markets[m] = {
      open: view(m, fs.findLast((f) => f.start <= now && now < f.end)) ?? null,
      next: view(m, fs.findLast((f) => f.start > now)) ?? null,
    };
  }
  return NextResponse.json({ network: "hedera:testnet", readAt: Date.now(), markets });
}

export const GET = withX402(
  handler,
  {
    "/api/forecast/latest": {
      accepts: { scheme: "exact", network: X402.network, payTo: X402.payTo, price: { asset: X402.asset, amount: X402.priceTinybar } },
      description: "Morado: each market's forecast for the open window and the next one, sealed on Hedera before its window, with calibrated confidence",
      mimeType: "application/json",
    },
  },
  server,
);
