// The latest-forecast feed, paywalled with x402 (v2, scheme "exact"): 0.05 HBAR a call on hedera:testnet, settled
// through the x402.org facilitator. Without a valid payment the route answers 402 with the price; with one, it returns
// each market's latest sealed forecast, its calibrated confidence and where it is sealed on Hedera. The same data is
// free on /record and on the mirror node: the feed sells a clean, single-call JSON view, not exclusive data.
import { NextResponse } from "next/server";
import { withX402 } from "@x402/next";
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { X402 } from "../../../../../ledger/x402-config.mjs";
import { latest, hashscanTopic } from "../../../../lib/record";
import calibration from "../../../../../data/calibration.json";
import { confidenceOf } from "../../../../../lib/confidence.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const server = new x402ResourceServer(new HTTPFacilitatorClient({ url: process.env.X402_FACILITATOR_URL ?? X402.facilitator })).register(X402.network, new ExactHederaScheme());

async function handler() {
  const rec = await latest();
  if (!rec.ok) return NextResponse.json({ error: "the Hedera mirror node did not answer" }, { status: 503 });
  const markets = {};
  for (const [m, r] of Object.entries(rec.markets)) {
    const f = r.forecast;
    markets[m] = f
      ? {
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
          hashscan: hashscanTopic(f.seq, f.topic),
        }
      : null;
  }
  return NextResponse.json({ network: "hedera:testnet", readAt: rec.readAt, markets });
}

export const GET = withX402(
  handler,
  {
    "/api/forecast/latest": {
      accepts: { scheme: "exact", network: X402.network, payTo: X402.payTo, price: { asset: X402.asset, amount: X402.priceTinybar } },
      description: "Morado: each market's latest forecast, sealed on Hedera before its window, with calibrated confidence",
      mimeType: "application/json",
    },
  },
  server,
);
