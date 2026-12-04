// Precomputes Ask the twin's preset scenarios in one gemini-3.8-flash call, so the site answers them with no
// model call at all. Asked against the latest sealed answers on HCS, the same context /api/ask uses.
// Usage: GEMINI_API_KEY=... node twin/presets.mjs   (writes site/app/ask/presets.json)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { generateJson } from "../lib/gemini.mjs";
import { readRecord } from "../ledger/messages.mjs";
import { ASK_MODEL, askPrompt, askSchema, finish } from "./ask.mjs";

const root = new URL("..", import.meta.url).pathname;
const TOPIC = process.env.HEDERA_TOPIC_ID ?? "0.0.11726504";
const MIRROR = "https://testnet.mirrornode.hedera.com";

export const PRESETS = [
  { id: "eth-drop", market: "eth", scenario: "ETH falls 5% in the next hour." },
  { id: "eth-rally", market: "eth", scenario: "ETH rallies 6% in an hour on strong news." },
  { id: "eth-whale", market: "eth", scenario: "One wallet sells $50M of ETH into the pool at once." },
  { id: "eth-quiet", market: "eth", scenario: "A quiet weekend: volume halves and the price barely moves." },
  { id: "hbar-drop", market: "hbar", scenario: "HBAR falls 8% in the next hour." },
  { id: "hbar-rally", market: "hbar", scenario: "HBAR jumps 10% in an hour on a new exchange listing." },
  { id: "hbar-outage", market: "hbar", scenario: "Hedera mainnet pauses for two hours, then resumes." },
  { id: "hbar-quiet", market: "hbar", scenario: "A quiet weekend: volume halves and the price barely moves." },
];

if (import.meta.url === `file://${process.argv[1]}`) {
  const record = await readRecord(MIRROR, TOPIC);
  const crowd = JSON.parse(readFileSync(`${root}site/app/crowd.json`, "utf8")).markets;
  const personas = Object.fromEntries(Object.entries(crowd).map(([m, c]) => [m, c.personas]));
  const cal = JSON.parse(readFileSync(`${root}data/calibration.json`, "utf8"));
  const base = {};
  for (const m of Object.keys(personas)) {
    const a = record.filter((x) => x.type === "answers" && x.market === m).at(-1);
    if (!a) throw new Error(`${m}: no sealed answers on ${TOPIC}`);
    base[m] = { seq: a.seq, asOf: a.asOf, context: a.context };
  }
  const questions = PRESETS.map((p) => ({ key: p.id, market: p.market, scenario: p.scenario, ctx: base[p.market].context }));
  const { json, modelVersion } = await generateJson(ASK_MODEL, askPrompt(personas, questions), askSchema(), { temperature: 0.2 });
  const out = {
    model: ASK_MODEL,
    modelVersion,
    calibration: cal.version,
    generatedAt: Math.floor(Date.now() / 1000),
    presets: PRESETS.map((p) => {
      const r = finish(personas[p.market], json, p.id, cal.markets[p.market]);
      if (r.coverage < 0.99) throw new Error(`${p.id}: answers cover only ${(r.coverage * 100).toFixed(1)}% of volume`);
      return { ...p, asOf: base[p.market].asOf, contextSeq: base[p.market].seq, ...r };
    }),
  };
  mkdirSync(`${root}site/app/ask`, { recursive: true });
  writeFileSync(`${root}site/app/ask/presets.json`, JSON.stringify(out, null, 1) + "\n");
  for (const p of out.presets) console.log(p.id, p.direction, p.band, p.pressure, `${p.answers.length} answers`);
}
