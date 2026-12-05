// Backtest (plan 6). Builds 6-hour windows from 5-minute bars, calibrates on training windows only,
// scores three baselines on every test window, and asks the twin about a stratified sample of test windows
// (plus a random sample of training windows for its calibration), several windows per model call.
// Usage: node backtest/run.mjs prepare            (no model calls; writes data/backtest/windows.json)
//        node backtest/run.mjs ask --max-calls N [--per-call 8|10] [--all]  (model calls; resumable; stops at the daily cap)
//          --all: once the sample is answered, go on to every other test window (the extended run, after submission)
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
const PER_CALL = 8; // default windows per model call, split across both markets; --per-call 10 is allowed
const PER_CALL_ALLOWED = [8, 10];
// Forecast calls kept free each Pacific day for live forecasts. Google's free tier resets at midnight Pacific
// (08:00 UTC in winter), so one Google day holds the forecasts for the 12:00, 18:00, 00:00 and 06:00 UTC windows:
// at most 4, one per window (a window already on HCS is never forecast again, however many runs try). Those run in Actions and are not in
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

// A window's answers are valid when every persona answered exactly once with a known action and an intensity
// in [0, 1]. Invalid windows are not recorded as answered, so they are asked again later.
function validWindow(personas, answers) {
  const ids = new Set(personas.map((p) => p.id));
  const seen = new Set();
  for (const a of answers) {
    if (!ids.has(a.persona) || seen.has(a.persona) || !["buy", "sell", "hold"].includes(a.action) || !(a.intensity >= 0 && a.intensity <= 1)) return false;
    seen.add(a.persona);
  }
  return seen.size === ids.size;
}

async function ask(maxCalls, perCall = PER_CALL, all = false) {
  if (!PER_CALL_ALLOWED.includes(perCall)) throw new Error(`--per-call must be one of ${PER_CALL_ALLOWED.join(", ")}`);
  const data = JSON.parse(readFileSync(join(DIR, "windows.json"), "utf8"));
  const crowds = Object.fromEntries(
    Object.keys(MARKETS).map((m) => [m, { name: MARKETS[m], personas: JSON.parse(readFileSync(join(root, "data", m, "backtest-personas.json"), "utf8")).personas }]),
  );
  const done = answered();
  // Order: training first (the calibrator needs it), then the test sample, then (with --all) every other test
  // window; newest first within each; alternate markets. The sample always finishes before the extended run starts.
  const rank = (w) => (w.sample === "train" ? 0 : w.sample ? 1 : 2);
  const pending = Object.fromEntries(
    Object.keys(MARKETS).map((m) => [
      m,
      data.markets[m].windows
        .filter((w) => (w.sample || (all && w.test)) && !done.has(`${m}-${w.t}`))
        .sort((a, b) => rank(a) - rank(b) || b.t - a.t)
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
    const batch = [...pending.eth.splice(0, perCall / 2), ...pending.hbar.splice(0, perCall / 2)];
    if (!batch.length) break;
    const text = prompt(crowds, batch, { withReasons: false });
    let json, modelVersion, usage;
    try {
      ({ json, modelVersion, usage } = await generateJson(MODELS.forecast, text, answerSchema(false), { temperature: 0 }));
    } catch (e) {
      // Counted already (every attempt counts). Stop here; a later run resumes with the same windows.
      console.log(`call ${c + 1} failed, nothing recorded: ${String(e.message).slice(0, 300)}`);
      process.exitCode = 2;
      break;
    }
    const valid = batch.filter((q) => validWindow(crowds[q.market].personas, json.filter((a) => a.question === q.key)));
    const file = join(DIR, "answers", `${Date.now()}.json`);
    writeFileSync(file, JSON.stringify({ model: MODELS.forecast, modelVersion, usage, perCall, questions: valid.map((q) => ({ key: q.key })), invalid: batch.filter((q) => !valid.includes(q)).map((q) => q.key), answers: json.filter((a) => valid.some((q) => q.key === a.question)) }) + "\n");
    console.log(`call ${c + 1}: ${batch.length} windows (${perCall} per call), ${valid.length} valid, ${json.length} answers, ${usage?.totalTokenCount} tokens`);
    if (valid.length < batch.length) {
      for (const q of batch.filter((q) => !valid.includes(q))) pending[q.market].unshift(q);
      if (perCall !== PER_CALL) {
        console.log(`invalid windows at ${perCall} per call: back to ${PER_CALL} per call`);
        perCall = PER_CALL;
      }
    }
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

// 95% Wilson score interval for a hit rate, as percentages.
export function wilson(hits, n, z = 1.96) {
  if (!n) return null;
  const p = hits / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.round(1000 * Math.max(0, c - h)) / 10, Math.round(1000 * Math.min(1, c + h)) / 10];
}

function report() {
  const data = JSON.parse(readFileSync(join(DIR, "windows.json"), "utf8"));
  const done = answered();
  const lines = ["# Results", "", "All numbers below are labelled BACKTEST. Generated by `node backtest/run.mjs report` from data/backtest; nothing here is written by hand.", "", "The twin answers a fixed sample of 60 test windows per market; those are the headline numbers. After the sample, backtest.yml keeps running daily on every other test window, including after submission; the \"all test windows\" columns for the twin fill in when that extended run finishes, and the sampled numbers do not change.", ""];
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
    const count = (ws, f, k) => {
      const n = ws.filter((w) => f(w)).length;
      const hits = ws.filter((w) => f(w) && f(w)[k] === w.actual[k]).length;
      return { n, hits, ci95: wilson(hits, n) };
    };
    const rate = (ws, f, k) => {
      const { n, hits, ci95 } = count(ws, f, k);
      return n ? `${((100 * hits) / n).toFixed(1)}% (${hits}/${n}; 95% CI ${ci95[0]} to ${ci95[1]}%)` : "n/a";
    };
    const methods = [
      ["Morado's twin", (w) => w.twin],
      ["Persistence", (w) => w.baselines.persistence],
      ["Momentum", (w) => w.baselines.momentum],
      ["Statistics-only cohorts", (w) => w.baselines.statsOnly],
    ];
    const allTest = windows.filter((w) => w.test);
    const sampled = allTest.filter((w) => w.sample);
    const allAnswered = allTest.filter((w) => w.twin).length;
    const allDone = allAnswered === allTest.length;
    lines.push(`## ${MARKETS[market]}`, "");
    lines.push(`Test windows: ${allTest.length}. Sampled for the twin: ${sampled.length} (${sampled.filter((w) => w.sample === "test-largest").length} largest moves, ${sampled.filter((w) => w.sample === "test-random").length} random). Twin answers received: ${sampled.filter((w) => w.twin).length} test, ${trainTwin.length} training.`, "");
    lines.push("| Method | Direction, sampled test windows | Band, sampled test windows | Direction, largest moves | Direction, random | Direction, all test windows | Band, all test windows |", "|---|---|---|---|---|---|---|");
    for (const [name, f] of methods) {
      const big = sampled.filter((w) => w.sample === "test-largest");
      const rnd = sampled.filter((w) => w.sample === "test-random");
      // The twin's all-test column is shown only once every test window is answered (the extended run); until then
      // it says how far that run has got, since a partial set is not a fair sample.
      const twinAll = (k) => (allDone ? rate(allTest, f, k) : allAnswered ? `in progress: ${allAnswered} of ${allTest.length} answered` : "not run");
      lines.push(`| ${name} | ${rate(sampled, f, "direction")} | ${rate(sampled, f, "band")} | ${rate(big, f, "direction")} | ${rate(rnd, f, "direction")} | ${name === "Morado's twin" ? twinAll("direction") : rate(allTest, f, "direction")} | ${name === "Morado's twin" ? twinAll("band") : rate(allTest, f, "band")} |`);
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
        // The extended run on every test window, after submission (ask --all).
        twinAnsweredAllTest: allAnswered,
        allTestComplete: allDone,
        methods: methods.map(([name, f]) => ({
          name,
          // The baselines are scored on the same windows the twin answered, so the comparison is like for like.
          sameWindows: { direction: count(sampled.filter((w) => w.twin), f, "direction"), band: count(sampled.filter((w) => w.twin), f, "band") },
          sampled: { direction: count(sampled, f, "direction"), band: count(sampled, f, "band") },
          largest: { direction: count(big, f, "direction") },
          allTest: name === "Morado's twin" && !allDone ? null : { direction: count(allTest, f, "direction"), band: count(allTest, f, "band") },
        })),
      };
    }
    lines.push("", "Three classes each (direction: buy, sell, neutral; band: low, normal, high), so chance is about 33%. Thresholds come from training windows only. Intervals are 95% Wilson score intervals.", "");
    lines.push("```json", JSON.stringify({ calibration, twinCalibration: twinCal }), "```", "");
  }
  writeFileSync(join(root, "docs", "RESULTS.md"), lines.join("\n"));
  writeFileSync(join(DIR, "results.json"), JSON.stringify(json, null, 1) + "\n");
  console.log(lines.join("\n"));
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "prepare") prepare();
else if (cmd === "calibrate") calibrate();
else if (cmd === "ask") await ask(Number(args.includes("--max-calls") ? args[args.indexOf("--max-calls") + 1] : 1), Number(args.includes("--per-call") ? args[args.indexOf("--per-call") + 1] : PER_CALL), args.includes("--all"));
else if (cmd === "report") report();
else console.log("usage: node backtest/run.mjs prepare|calibrate|ask|report");
