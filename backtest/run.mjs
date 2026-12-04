// Backtest (plan 6). Builds 6-hour windows from 5-minute bars, calibrates on training windows only,
// scores three baselines on every test window, and asks the twin about a stratified sample of test windows
// (plus a random sample of training windows for its calibration), several windows per model call.
// Usage: node backtest/run.mjs prepare            (no model calls; writes data/backtest/windows.json)
//        node backtest/run.mjs ask --max-calls N  (model calls; resumable; stops at the daily cap)
//        node backtest/run.mjs calibrate          (no model calls; writes data/calibration.json for the live jobs)
//        node backtest/run.mjs report             (no model calls; writes docs/RESULTS.md)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readBars } from "../collector/bars.mjs";
import { rng } from "../personas/cluster.mjs";
import { MODELS, generateJson, readUsage, usedToday } from "../lib/gemini.mjs";
import { createHash } from "node:crypto";
import { WINDOW, aggregate, answerSchema, classifyBand, classifyDirection, context, outcome, prompt, terciles } from "../twin/core.mjs";

const root = new URL("..", import.meta.url).pathname;
const DIR = join(root, "data", "backtest");
export const SPLIT = {
  start: Date.parse("2025-12-04T00:00:00Z") / 1000,
  test: Date.parse("2026-08-04T00:00:00Z") / 1000,
  end: Date.parse("2026-12-04T00:00:00Z") / 1000,
};
export const MARKETS = { eth: "ETH/USDC, Uniswap v3 0.05%, Ethereum", hbar: "HBAR/USDC, SaucerSwap V2 0.15%, Hedera" };
const SAMPLE = { testLargest: 30, testRandom: 30, train: 30 };
const PER_CALL = 8; // windows per model call, split across both markets
// Forecast calls kept free each Pacific day for live forecasts. Google's free tier resets at midnight Pacific
// (08:00 UTC in winter), so one Google day holds the 11:25, 17:25, 23:25 and next 05:25 UTC runs: at most 4,
// one per window (a window already on HCS is never forecast again). Those run in Actions and are not in
// data/model-usage.json, which is why they are reserved here rather than counted.
const LIVE_RESERVE = 4;

function months(from, to) {
  const out = [];
  for (let d = new Date(from * 1000); d < new Date(to * 1000); d.setUTCMonth(d.getUTCMonth() + 1, 1)) out.push(d.toISOString().slice(0, 7));
  return out;
}

function loadBars(market) {
  return months(SPLIT.start - 8 * 86400, SPLIT.end).flatMap((m) => readBars(market, m)).sort((a, b) => a.t - b.t);
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
};
const sym = (values) => {
  // symmetric neutral zone: a third of training values fall inside (-q, q)
  const q = [...values].map(Math.abs).sort((a, b) => a - b)[Math.floor(values.length / 3)];
  return [-q, q];
};

// Stats-only cohorts: each persona acts on its historical averages in the current context.
function statsOnly(personas, ctx) {
  let pressure = 0, strong = 0;
  for (const p of personas) {
    const s = p.stats;
    let pBuy = s.buyVolumeShare;
    if (ctx.return1h !== null && ctx.return1h <= -0.01 && s.buyShareAfterDrop !== null) pBuy = s.buyShareAfterDrop;
    if (ctx.return1h !== null && ctx.return1h >= 0.01 && s.sellShareAfterRise !== null) pBuy = 1 - s.sellShareAfterRise;
    const lean = 2 * pBuy - 1;
    pressure += lean * p.volumeShare;
    if (Math.abs(lean) >= 0.6) strong += p.volumeShare;
  }
  return { pressure, strongShare: strong };
}

function prepare() {
  mkdirSync(DIR, { recursive: true });
  const out = { split: SPLIT, markets: {} };
  for (const market of Object.keys(MARKETS)) {
    const bars = loadBars(market);
    const personas = JSON.parse(readFileSync(join(root, "data", market, "backtest-personas.json"), "utf8")).personas;
    const windows = [];
    for (let t = SPLIT.start; t < SPLIT.end; t += WINDOW) {
      const o = outcome(bars, t);
      if (!o.volumeUsd) continue;
      const prev = outcome(bars, t - WINDOW);
      const ctx = context(bars, t);
      windows.push({ t, test: t >= SPLIT.test, ctx, outcome: o, prev: { flowShare: prev.flowShare, realizedVol: prev.realizedVol, return: prev.return }, stats: statsOnly(personas, ctx) });
    }
    const train = windows.filter((w) => !w.test);
    const cal = {
      actualDirection: sym(train.map((w) => w.outcome.flowShare)),
      actualBand: terciles(train.map((w) => w.outcome.realizedVol)),
      momentum: sym(train.map((w) => w.prev.return ?? 0)),
      statsDirectionCenter: median(train.map((w) => w.stats.pressure)),
      statsBand: terciles(train.map((w) => w.stats.strongShare)),
    };
    cal.statsDirection = sym(train.map((w) => w.stats.pressure - cal.statsDirectionCenter));
    for (const w of windows) {
      w.actual = { direction: classifyDirection(w.outcome.flowShare, cal.actualDirection), band: classifyBand(w.outcome.realizedVol, cal.actualBand) };
      const persistBand = classifyBand(w.prev.realizedVol, cal.actualBand);
      w.baselines = {
        persistence: { direction: classifyDirection(w.prev.flowShare, cal.actualDirection), band: persistBand },
        momentum: { direction: classifyDirection(w.prev.return ?? 0, cal.momentum), band: persistBand },
        statsOnly: { direction: classifyDirection(w.stats.pressure - cal.statsDirectionCenter, cal.statsDirection), band: classifyBand(w.stats.strongShare, cal.statsBand) },
      };
    }
    // Stratified sample: the 30 largest-move test windows, 30 random others, and 30 random training windows.
    const rand = rng(market === "eth" ? 1 : 2);
    const shuffle = (xs) => xs.map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const test = windows.filter((w) => w.test);
    const largest = [...test].sort((a, b) => Math.abs(b.outcome.return) - Math.abs(a.outcome.return)).slice(0, SAMPLE.testLargest);
    const largestSet = new Set(largest.map((w) => w.t));
    const randomTest = shuffle(test.filter((w) => !largestSet.has(w.t))).slice(0, SAMPLE.testRandom);
    const randomTrain = shuffle(train).slice(0, SAMPLE.train);
    for (const w of largest) w.sample = "test-largest";
    for (const w of randomTest) w.sample = "test-random";
    for (const w of randomTrain) w.sample = "train";
    out.markets[market] = { calibration: cal, windows };
    console.log(`${market}: ${windows.length} windows (${train.length} training, ${test.length} test); sample ${largest.length + randomTest.length} test + ${randomTrain.length} training`);
  }
  writeFileSync(join(DIR, "windows.json"), JSON.stringify(out));
}

function answered() {
  const done = new Map();
  if (!existsSync(join(DIR, "answers"))) return done;
  for (const f of readdirSync(join(DIR, "answers"))) {
    const call = JSON.parse(readFileSync(join(DIR, "answers", f), "utf8"));
    for (const q of call.questions) done.set(q.key, { answers: call.answers.filter((a) => a.question === q.key), model: call.modelVersion });
  }
  return done;
}

async function ask(maxCalls) {
  const data = JSON.parse(readFileSync(join(DIR, "windows.json"), "utf8"));
  const crowds = Object.fromEntries(
    Object.keys(MARKETS).map((m) => [m, { name: MARKETS[m], personas: JSON.parse(readFileSync(join(root, "data", m, "backtest-personas.json"), "utf8")).personas }]),
  );
  const done = answered();
  // Order: training first (the calibrator needs it), then the test sample; alternate markets.
  const pending = Object.fromEntries(
    Object.keys(MARKETS).map((m) => [
      m,
      data.markets[m].windows
        .filter((w) => w.sample && !done.has(`${m}-${w.t}`))
        .sort((a, b) => (a.sample === "train") - (b.sample === "train") || a.t - b.t)
        .reverse()
        .map((w) => ({ key: `${m}-${w.t}`, market: m, ctx: w.ctx })),
    ]),
  );
  mkdirSync(join(DIR, "answers"), { recursive: true });
  const cap = readUsage().dailyCap;
  for (let c = 0; c < maxCalls; c++) {
    const used = usedToday(MODELS.forecast);
    const liveReserve = LIVE_RESERVE; // live forecasts run since Dec 4
    if (used >= cap - liveReserve) {
      console.log(`stopping: ${used} of ${cap} used today on ${MODELS.forecast} (${liveReserve} kept for live)`);
      break;
    }
    const batch = [...pending.eth.splice(0, PER_CALL / 2), ...pending.hbar.splice(0, PER_CALL / 2)];
    if (!batch.length) break;
    const text = prompt(crowds, batch, { withReasons: false });
    const { json, modelVersion, usage } = await generateJson(MODELS.forecast, text, answerSchema(false), { temperature: 0 });
    const file = join(DIR, "answers", `${Date.now()}.json`);
    writeFileSync(file, JSON.stringify({ model: MODELS.forecast, modelVersion, usage, questions: batch.map((q) => ({ key: q.key })), answers: json }) + "\n");
    console.log(`call ${c + 1}: ${batch.length} windows, ${json.length} answers, ${usage?.totalTokenCount} tokens`);
  }
}

// Maps the twin's raw output to classes, from training windows only.
function twinCalibration(trainTwin) {
  if (trainTwin.length < 10) return null;
  const center = median(trainTwin.map((w) => w.twinRaw.pressure));
  return { center, direction: sym(trainTwin.map((w) => w.twinRaw.pressure - center)), band: terciles(trainTwin.map((w) => w.twinRaw.strongShare)), trainingWindows: trainTwin.length };
}

// Writes data/calibration.json for the live jobs: the outcome thresholds and the twin's thresholds,
// all from training windows only. The version is a hash of the content, recorded in every forecast.
function calibrate() {
  const data = JSON.parse(readFileSync(join(DIR, "windows.json"), "utf8"));
  const done = answered();
  const markets = {};
  for (const market of Object.keys(MARKETS)) {
    const { windows, calibration } = data.markets[market];
    const personas = JSON.parse(readFileSync(join(root, "data", market, "backtest-personas.json"), "utf8")).personas;
    const trainTwin = windows.filter((w) => w.sample === "train" && done.has(`${market}-${w.t}`)).map((w) => ({ twinRaw: aggregate(personas, done.get(`${market}-${w.t}`).answers) }));
    const twin = twinCalibration(trainTwin);
    if (!twin) throw new Error(`${market}: fewer than 10 training windows answered`);
    markets[market] = { actualDirection: calibration.actualDirection, actualBand: calibration.actualBand, twin };
  }
  const version = createHash("sha256").update(JSON.stringify(markets)).digest("hex").slice(0, 12);
  writeFileSync(join(root, "data", "calibration.json"), JSON.stringify({ version, trainingPeriod: { from: SPLIT.start, to: SPLIT.test }, markets }, null, 1) + "\n");
  console.log(`calibration ${version}`);
}

function report() {
  const data = JSON.parse(readFileSync(join(DIR, "windows.json"), "utf8"));
  const done = answered();
  const lines = ["# Results", "", "All numbers below are labelled BACKTEST. Generated by `node backtest/run.mjs report` from data/backtest; nothing here is written by hand.", ""];
  const json = { generatedAt: Math.floor(Date.now() / 1000), split: SPLIT, markets: {} };
  for (const market of Object.keys(MARKETS)) {
    const { windows, calibration } = data.markets[market];
    const personas = JSON.parse(readFileSync(join(root, "data", market, "backtest-personas.json"), "utf8")).personas;
    for (const w of windows) {
      const d = done.get(`${market}-${w.t}`);
      if (d) w.twinRaw = aggregate(personas, d.answers);
    }
    const trainTwin = windows.filter((w) => w.sample === "train" && w.twinRaw);
    const twinCal = twinCalibration(trainTwin);
    if (twinCal) for (const w of windows) if (w.twinRaw) w.twin = { direction: classifyDirection(w.twinRaw.pressure - twinCal.center, twinCal.direction), band: classifyBand(w.twinRaw.strongShare, twinCal.band) };
    const count = (ws, f, k) => ({ n: ws.filter((w) => f(w)).length, hits: ws.filter((w) => f(w) && f(w)[k] === w.actual[k]).length });
    const rate = (ws, f, k) => {
      const n = ws.filter((w) => f(w)).length;
      const hits = ws.filter((w) => f(w) && f(w)[k] === w.actual[k]).length;
      return n ? `${((100 * hits) / n).toFixed(1)}% (${hits}/${n})` : "n/a";
    };
    const methods = [
      ["Morado's twin", (w) => w.twin],
      ["Persistence", (w) => w.baselines.persistence],
      ["Momentum", (w) => w.baselines.momentum],
      ["Statistics-only cohorts", (w) => w.baselines.statsOnly],
    ];
    const allTest = windows.filter((w) => w.test);
    const sampled = allTest.filter((w) => w.sample);
    lines.push(`## ${MARKETS[market]}`, "");
    lines.push(`Test windows: ${allTest.length}. Sampled for the twin: ${sampled.length} (${sampled.filter((w) => w.sample === "test-largest").length} largest moves, ${sampled.filter((w) => w.sample === "test-random").length} random). Twin answers received: ${sampled.filter((w) => w.twin).length} test, ${trainTwin.length} training.`, "");
    lines.push("| Method | Direction, sampled test windows | Band, sampled test windows | Direction, largest moves | Direction, random | Direction, all test windows | Band, all test windows |", "|---|---|---|---|---|---|---|");
    for (const [name, f] of methods) {
      const big = sampled.filter((w) => w.sample === "test-largest");
      const rnd = sampled.filter((w) => w.sample === "test-random");
      lines.push(`| ${name} | ${rate(sampled, f, "direction")} | ${rate(sampled, f, "band")} | ${rate(big, f, "direction")} | ${rate(rnd, f, "direction")} | ${name === "Morado's twin" ? "not run" : rate(allTest, f, "direction")} | ${name === "Morado's twin" ? "not run" : rate(allTest, f, "band")} |`);
    }
    {
      const big = sampled.filter((w) => w.sample === "test-largest");
      json.markets[market] = {
        name: MARKETS[market],
        testWindows: allTest.length,
        sampled: sampled.length,
        sampledLargest: big.length,
        twinAnsweredTest: sampled.filter((w) => w.twin).length,
        twinAnsweredTraining: trainTwin.length,
        trainingSample: windows.filter((w) => w.sample === "train").length,
        complete: sampled.every((w) => w.twin),
        methods: methods.map(([name, f]) => ({
          name,
          // The baselines are scored on the same windows the twin answered, so the comparison is like for like.
          sameWindows: { direction: count(sampled.filter((w) => w.twin), f, "direction"), band: count(sampled.filter((w) => w.twin), f, "band") },
          sampled: { direction: count(sampled, f, "direction"), band: count(sampled, f, "band") },
          largest: { direction: count(big, f, "direction") },
          allTest: name === "Morado's twin" ? null : { direction: count(allTest, f, "direction"), band: count(allTest, f, "band") },
        })),
      };
    }
    lines.push("", "Three classes each (direction: buy, sell, neutral; band: low, normal, high), so chance is about 33%. Thresholds come from training windows only.", "");
    lines.push("```json", JSON.stringify({ calibration, twinCalibration: twinCal }), "```", "");
  }
  writeFileSync(join(root, "docs", "RESULTS.md"), lines.join("\n"));
  writeFileSync(join(DIR, "results.json"), JSON.stringify(json, null, 1) + "\n");
  console.log(lines.join("\n"));
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "prepare") prepare();
else if (cmd === "calibrate") calibrate();
else if (cmd === "ask") await ask(Number(args.includes("--max-calls") ? args[args.indexOf("--max-calls") + 1] : 1));
else if (cmd === "report") report();
else console.log("usage: node backtest/run.mjs prepare|calibrate|ask|report");
