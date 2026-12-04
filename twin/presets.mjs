// Precomputes Ask the twin's preset scenarios in one batched call, so the site answers them with no model call
// at all. Asked against the latest sealed answers on HCS, the same context /api/ask uses. The model is
// gemini-3.8-flash; PRESET_MODEL=forecast uses gemini-3.6-flash instead, when 3.8 is unavailable and the
// Pacific day's 3.6 budget (forecast runs included) still fits.
// Usage: GEMINI_API_KEY=... [PRESET_MODEL=forecast] [ASK_HEDERA_PRIVATE_KEY=...] node twin/presets.mjs
// (writes site/app/ask/presets.json, and seals the presets on the Ask topic when the Ask key is set)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { MODELS, generateJson } from "../lib/gemini.mjs";
import { readRecord } from "../ledger/messages.mjs";
import { ASK_MODEL, askPrompt, askSchema, finish } from "./ask.mjs";
import { sealPresets } from "../scripts/ask/seal-presets.mjs";

const root = new URL("..", import.meta.url).pathname;
const TOPIC = process.env.HEDERA_TOPIC_ID ?? "0.0.11726504";
const MODEL = { writer: ASK_MODEL, forecast: MODELS.forecast }[process.env.PRESET_MODEL ?? "writer"];
if (!MODEL) throw new Error("PRESET_MODEL must be writer or forecast");
const MIRROR = "https://testnet.mirrornode.hedera.com";

export const PRESETS = JSON.parse(readFileSync(`${root}twin/preset-list.json`, "utf8"));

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
  const { json, modelVersion } = await generateJson(MODEL, askPrompt(personas, questions), askSchema(), { temperature: 0.2 });
  const out = {
    model: MODEL,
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
  // Sealed once, as they are generated, when the Ask key is available here; otherwise by scripts/ask/seal-presets.mjs.
  if (process.env.ASK_HEDERA_PRIVATE_KEY) await sealPresets(out);
  else console.log("presets not sealed here (no ASK_HEDERA_PRIVATE_KEY): run scripts/ask/seal-presets.mjs where the Ask key is");
}
