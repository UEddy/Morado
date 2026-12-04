// Writes each persona's ENS label and 2-sentence description once, from its statistics only,
// in one batched request on the writer model. Output: data/<market>/persona-text.json.
// Usage: node personas/write-text.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { MODELS, generateJson } from "../lib/gemini.mjs";
import { statsHash, validate } from "../lib/persona-text.mjs";

const root = new URL("..", import.meta.url).pathname;
const MARKETS = { eth: "ETH/USDC on Uniswap (Ethereum)", hbar: "HBAR/USDC on SaucerSwap (Hedera)" };

const pct = (x) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);
const round = (x) => (x === null ? "n/a" : Number(x.toPrecision(3)));

function summarize(market, p) {
  const s = p.stats;
  return {
    key: `${market}:${p.id}`,
    market: MARKETS[market],
    kind: p.kind === "occasional" ? "wallets with fewer than 3 trades, pooled" : "cluster",
    wallets: p.wallets,
    shareOfVolume: pct(p.volumeShare),
    medianTradesPerWalletIn60Days: round(s.medianTrades),
    medianTradeSizeUsd: round(s.medianSizeUsd),
    shareOfVolumeThatBuys: pct(s.buyVolumeShare),
    buyShareOfTradesAfterA1hDropOf1pct: pct(s.buyShareAfterDrop),
    tradesAfterDrops: s.tradesAfterDrop,
    sellShareOfTradesAfterA1hRiseOf1pct: pct(s.sellShareAfterRise),
    tradesAfterRises: s.tradesAfterRise,
    medianMinutesFromMoveToTrade: round(s.medianReactionMinutes),
    medianDistinctUtcHoursActive: round(s.medianActiveHours),
  };
}

async function main() {
  const data = Object.fromEntries(
    Object.keys(MARKETS).map((m) => [m, JSON.parse(readFileSync(`${root}data/${m}/personas.json`, "utf8"))]),
  );
  const cards = Object.entries(data).flatMap(([m, d]) => d.personas.map((p) => summarize(m, p)));
  const prompt = `You name and describe groups of real traders. Each card below is one group of wallets, clustered from 60 days of on-chain swaps in one market.
For every card return:
- key: copied exactly.
- label: a short ENS label for the group: lowercase letters, digits and single hyphens only, 3 to 32 characters, describing how the group trades (for example dip-buyers or momentum-sellers). Do not include the market name. Labels must be unique within a market. The pooled group of wallets with fewer than 3 trades must be labelled occasional-traders.
- description: exactly 2 plain sentences that a non-trader understands, grounded in the card's numbers (quote one or two of them). Describe behaviour only; no advice, no predictions, no hype. Do not use en dashes or em dashes. A group whose wallets trade thousands of times with minute-level reactions should be described as automated.
Cards: ${JSON.stringify(cards)}`;
  const schema = {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: { key: { type: "STRING" }, label: { type: "STRING" }, description: { type: "STRING" } },
      required: ["key", "label", "description"],
    },
  };
  const promptSha = createHash("sha256").update(prompt).digest("hex");
  const { json, modelVersion, usage, requestNumberToday } = await generateJson(MODELS.writer, prompt, schema, { temperature: 0.3 });
  const entries = new Map(json.map((e) => [e.key, e]));
  const errors = Object.entries(data).flatMap(([m, d]) => validate(m, entries, d.personas));
  if (errors.length) {
    writeFileSync(`${root}data/persona-text.rejected.json`, JSON.stringify(json, null, 1) + "\n");
    throw new Error(`writer output rejected (saved to data/persona-text.rejected.json):\n${errors.join("\n")}`);
  }
  for (const [m, d] of Object.entries(data)) {
    const out = {
      writer: { model: MODELS.writer, modelVersion, promptSha, generatedAt: new Date().toISOString() },
      personas: Object.fromEntries(
        d.personas.map((p) => {
          const e = entries.get(`${m}:${p.id}`);
          return [p.id, { label: e.label, description: e.description.trim(), statsHash: statsHash(p) }];
        }),
      ),
    };
    writeFileSync(`${root}data/${m}/persona-text.json`, JSON.stringify(out, null, 1) + "\n");
  }
  console.log(JSON.stringify({ model: MODELS.writer, modelVersion, requestNumberToday, usage }, null, 1));
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
