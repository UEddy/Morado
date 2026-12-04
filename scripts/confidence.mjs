// Writes the "confidence" table into data/calibration.json from training windows only (see lib/confidence.mjs).
// No model calls and no test windows: it uses the twin's answers on the 30 sampled training windows per market,
// classified with the calibration's own thresholds, and the outcome classes of every training window.
// The calibration's version (a hash of its "markets" thresholds) is unchanged, so live forecasts are unaffected.
// Usage: node scripts/confidence.mjs
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { aggregate, classifyBand, classifyDirection } from "../twin/core.mjs";

export const K = 3; // pseudo-windows at the base rate
const root = new URL("..", import.meta.url).pathname;
const calPath = `${root}data/calibration.json`;

// called: [{ called, actual }] for the training windows the twin answered; allActual: every training window's class.
export function confidenceTable(classes, called, allActual) {
  const out = {};
  for (const c of classes) {
    const base = allActual.filter((a) => a === c).length / allActual.length;
    const mine = called.filter((w) => w.called === c);
    const hits = mine.filter((w) => w.actual === c).length;
    out[c] = { calls: mine.length, hits, base: round(base), confidence: round((hits + K * base) / (mine.length + K)) };
  }
  return out;
}
const round = (x) => Math.round(x * 10000) / 10000;

if (import.meta.url === `file://${process.argv[1]}`) {
  const cal = JSON.parse(readFileSync(calPath, "utf8"));
  const data = JSON.parse(readFileSync(`${root}data/backtest/windows.json`, "utf8"));
  const done = new Map();
  for (const f of readdirSync(`${root}data/backtest/answers`)) {
    const call = JSON.parse(readFileSync(`${root}data/backtest/answers/${f}`, "utf8"));
    for (const q of call.questions) done.set(q.key, call.answers.filter((a) => a.question === q.key));
  }
  const markets = {};
  for (const [market, m] of Object.entries(cal.markets)) {
    const personas = JSON.parse(readFileSync(`${root}data/${market}/backtest-personas.json`, "utf8")).personas;
    const train = data.markets[market].windows.filter((w) => !w.test && w.t < cal.trainingPeriod.to);
    const answered = train.filter((w) => w.sample === "train" && done.has(`${market}-${w.t}`));
    const rows = answered.map((w) => {
      const raw = aggregate(personas, done.get(`${market}-${w.t}`));
      return {
        direction: { called: classifyDirection(raw.pressure - m.twin.center, m.twin.direction), actual: classifyDirection(w.outcome.flowShare, m.actualDirection) },
        band: { called: classifyBand(raw.strongShare, m.twin.band), actual: classifyBand(w.outcome.realizedVol, m.actualBand) },
      };
    });
    markets[market] = {
      trainingWindows: train.length,
      twinTrainingWindows: rows.length,
      direction: confidenceTable(["buy", "sell", "neutral"], rows.map((r) => r.direction), train.map((w) => classifyDirection(w.outcome.flowShare, m.actualDirection))),
      band: confidenceTable(["low", "normal", "high"], rows.map((r) => r.band), train.map((w) => classifyBand(w.outcome.realizedVol, m.actualBand))),
    };
  }
  const version = createHash("sha256").update(JSON.stringify(markets)).digest("hex").slice(0, 12);
  cal.confidence = { version, k: K, method: "(hits + k * base) / (calls + k), training windows only; gate when below base", markets };
  writeFileSync(calPath, JSON.stringify(cal, null, 1) + "\n");
  console.log(`confidence ${version}`);
  for (const [mk, v] of Object.entries(markets)) for (const part of ["direction", "band"]) console.log(mk, part, JSON.stringify(v[part]));
}
