// Writes app/crowd.json: the live personas of both markets with their reviewed labels and descriptions.
// Run after the personas or overrides change: npm run crowd (from site/).
import { readFileSync, writeFileSync } from "node:fs";
import { personaText } from "../../lib/persona-text.mjs";

const root = new URL("../../", import.meta.url).pathname;
const MARKETS = {
  eth: { name: "ETH/USDC", venue: "Uniswap v3 0.05%, Ethereum", asset: "ETH" },
  hbar: { name: "HBAR/USDC", venue: "SaucerSwap V2 0.15%, Hedera", asset: "HBAR" },
};
const out = { generatedFrom: "data/<market>/personas.json, persona-text.json, persona-text.overrides.json", markets: {} };
for (const [m, meta] of Object.entries(MARKETS)) {
  const data = JSON.parse(readFileSync(`${root}data/${m}/personas.json`, "utf8"));
  const text = personaText(m);
  out.markets[m] = {
    ...meta,
    summary: { ...data.summary, days: data.summary.days.length },
    personas: data.personas.map((p) => ({
      id: p.id,
      kind: p.kind,
      label: text[p.id].label,
      description: text[p.id].description,
      wallets: p.wallets,
      trades: p.trades,
      volumeShare: p.volumeShare,
      stats: p.stats,
    })),
  };
}
writeFileSync(new URL("../app/crowd.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(Object.entries(out.markets).map(([m, d]) => `${m}: ${d.personas.length} personas`).join(", "));
