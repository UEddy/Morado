// Live jobs (plan 5.2, 5.3), run every 6 hours by .github/workflows/twin.yml.
//   node twin/live.mjs forecast   one model call for both markets; commits answers and forecast to HCS before the window
//   node twin/live.mjs score      scores every forecast whose window ended at least 30 minutes ago
//   add --dry-run to either to print the messages instead of submitting them (forecast still calls the model)
// Needs GEMINI_API_KEY, THEGRAPH_API_KEY, HEDERA_AGENT_ACCOUNT_ID, HEDERA_AGENT_PRIVATE_KEY; PERSONA_SEED to have each
// persona submit its own answer from its own account. The topic comes from ledger/topics.mjs: a forecast goes to the
// topic in force at its window's start, and its score to the same topic.
import { readFileSync } from "node:fs";
import { AccountId, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { liveBars } from "../collector/bars.mjs";
import { MODELS, generateJson } from "../lib/gemini.mjs";
import { answersHash, answersMessage, forecastMessage, personaAnswerMessage, scoreMessage } from "../ledger/messages.mjs";
import { TOPICS, key, readAll, topicFor } from "../ledger/topics.mjs";
import { personaKey, personaLabels } from "../lib/persona-keys.mjs";
import { clientFromEnv, mirrorUrl } from "../scripts/lib/hedera.mjs";
import { WINDOW, aggregate, answerSchema, classifyBand, classifyDirection, context, outcome, prompt } from "./core.mjs";

const root = new URL("..", import.meta.url).pathname;
export const MARKETS = { eth: "ETH/USDC, Uniswap v3 0.05%, Ethereum", hbar: "HBAR/USDC, SaucerSwap V2 0.15%, Hedera" };
const MIN_LEAD = 5 * 60; // a forecast is only made if at least 5 minutes remain before its window
const SCORE_DELAY = 30 * 60; // indexers get 30 minutes after a window ends before it is scored
const CONTEXT_DAYS = 8; // 7-day volume average plus margin

// The next 6-hour window (00, 06, 12, 18 UTC) that starts after now.
export function nextWindow(now) {
  const start = Math.floor(now / WINDOW) * WINDOW + WINDOW;
  return { start, end: start + WINDOW };
}

// Raw twin output to the published classes, with the training-only calibration.
export function classify(raw, cal) {
  return { direction: classifyDirection(raw.pressure - cal.twin.center, cal.twin.direction), band: classifyBand(raw.strongShare, cal.twin.band) };
}

export function actual(o, cal) {
  return { direction: classifyDirection(o.flowShare, cal.actualDirection), band: classifyBand(o.realizedVol, cal.actualBand) };
}

// The backtest's two simple baselines for the same window, from the 6 hours before it, with the same
// training-only thresholds (momentum's come from data/backtest/windows.json). Scored beside the twin.
export function baselines(prev, cal, momentum) {
  const band = classifyBand(prev.realizedVol, cal.actualBand);
  return {
    persistence: { direction: classifyDirection(prev.flowShare, cal.actualDirection), band },
    momentum: { direction: classifyDirection(prev.return ?? 0, momentum), band },
  };
}

const consensusSeconds = (ts) => Number(String(ts).split(".")[0]);
const round = (x, d = 4) => Number(x.toFixed(d));

function setup() {
  const network = process.env.HEDERA_NETWORK ?? "testnet";
  return { network, mirror: mirrorUrl(network), calibration: JSON.parse(readFileSync(`${root}data/calibration.json`, "utf8")) };
}

// Each persona's own account and key, when the persona accounts exist and PERSONA_SEED is set. Null otherwise.
function personaSigners(market) {
  const seed = process.env.PERSONA_SEED;
  const accounts = JSON.parse(readFileSync(`${root}data/persona-accounts.json`, "utf8")).accounts[market];
  if (!seed || !accounts) return null;
  return Object.fromEntries(Object.entries(accounts).map(([label, id]) => [label, { accountId: AccountId.fromString(id), key: personaKey(seed, market, label) }]));
}

async function submit(client, topicId, text) {
  const tx = await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(text).execute(client);
  return (await tx.getReceipt(client)).topicSequenceNumber.toString();
}

// Waits until the mirror node's newest record file is under 60 s old (at most 3 minutes), else stops the run.
export async function mirrorCaughtUp(mirror, { maxWaitMs = 180_000, fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const until = Date.now() + maxWaitMs;
  for (;;) {
    const b = (await (await fetchFn(`${mirror}/api/v1/blocks?order=desc&limit=1`)).json()).blocks?.[0];
    const lag = Date.now() / 1000 - Number(String(b?.timestamp?.to ?? 0).split(".")[0]);
    if (lag < 60) return lag;
    if (Date.now() > until) throw new Error(`mirror node is ${Math.round(lag)} s behind; not forecasting without an up-to-date record`);
    await sleep(10_000);
  }
}

async function forecast({ dryRun }) {
  const { mirror, calibration } = setup();
  const now = Date.now() / 1000;
  const { start, end } = nextWindow(now);
  // At most one model call per window: skip if this window already has a forecast on the record.
  const topicId = topicFor(start);
  // Several scheduled runs try each window and queue one behind another; read the record only once the mirror node
  // has caught up to the last minute, so a forecast sealed by the run just before is seen and no second model call is made.
  await mirrorCaughtUp(mirror);
  const record = await readAll(mirror);
  if (record.some((m) => m.type === "forecast" && m.start === start)) {
    console.log(`window ${new Date(start * 1000).toISOString()} already forecast; nothing to do`);
    return;
  }
  // Checked after the record, so a late attempt on a window already sealed is a quiet no-op.
  const lead = start - Date.now() / 1000;
  if (lead < MIN_LEAD) throw new Error(`too late: window ${new Date(start * 1000).toISOString()} starts in ${Math.round(lead)} s`);
  const asOf = Math.floor(now / 300) * 300;
  const crowds = {};
  const questions = [];
  for (const market of Object.keys(MARKETS)) {
    const personas = JSON.parse(readFileSync(`${root}data/${market}/personas.json`, "utf8")).personas;
    crowds[market] = { name: MARKETS[market], personas };
    const bars = await liveBars(market, asOf - CONTEXT_DAYS * 86400, asOf);
    if (!bars.length) throw new Error(`${market}: no recent bars`);
    questions.push({ key: `${market}-${start}`, market, ctx: context(bars, asOf) });
  }
  const { json, modelVersion } = await generateJson(MODELS.forecast, prompt(crowds, questions), answerSchema(true), { temperature: 0 });
  const messages = [];
  for (const q of questions) {
    const personas = crowds[q.market].personas;
    const ids = new Set(personas.map((p) => p.id));
    const seen = new Set();
    const answers = json
      .filter((a) => a.question === q.key && ids.has(a.persona) && !seen.has(a.persona) && seen.add(a.persona))
      .map((a) => ({ id: a.persona, action: a.action, intensity: round(Math.max(0, Math.min(1, a.intensity)), 2), reason: a.reason }));
    const raw = aggregate(personas, answers.map((a) => ({ persona: a.id, action: a.action, intensity: a.intensity })));
    if (raw.coverage < 0.99) throw new Error(`${q.market}: answers cover only ${(raw.coverage * 100).toFixed(1)}% of volume`);
    const cal = calibration.markets[q.market];
    const cls = classify(raw, cal);
    const ctx = Object.fromEntries(Object.entries(q.ctx).map(([k, v]) => [k, typeof v === "number" ? round(v, 6) : v]));
    messages.push({
      market: q.market,
      personas,
      answerList: answers,
      answers: answersMessage({ market: q.market, windowStart: start, asOf, context: ctx, model: MODELS.forecast, modelVersion, answers }),
      forecast: (answersSeq, answerSeqs) =>
        forecastMessage({ market: q.market, windowStart: start, windowEnd: end, pressure: round(raw.pressure), strongShare: round(raw.strongShare), direction: cls.direction, band: cls.band, answersHash: answersHash(answers), answersSeq, answerSeqs, model: modelVersion ?? MODELS.forecast, calibration: calibration.version }),
    });
  }
  if (dryRun) {
    for (const m of messages) console.log(m.answers, "\n", m.forecast(0));
    return;
  }
  const { client, accountId, key: agentKey } = clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY");
  const personasSign = TOPICS.find((t) => t.id === topicId).personas === true;
  try {
    for (const m of messages) {
      // 1. Each persona submits its own answer, signed and paid for by its own account (on a topic that allows it).
      let answerSeqs;
      const signers = personasSign ? personaSigners(m.market) : null;
      if (signers) {
        answerSeqs = [];
        const labels = personaLabels(m.market);
        for (const p of m.personas.map(({ id }) => ({ id, label: labels[id] }))) {
          const a = m.answerList.find((x) => x.id === p.id);
          const signer = signers[p.label];
          if (!a || !signer) {
            answerSeqs.push(null);
            continue;
          }
          try {
            client.setOperator(signer.accountId, signer.key);
            answerSeqs.push(Number(await submit(client, topicId, personaAnswerMessage({ market: m.market, windowStart: start, id: p.id, label: p.label, ...a }))));
          } catch (e) {
            console.log(`${m.market}: ${p.label} could not submit its answer: ${String(e.message ?? e).slice(0, 200)}`);
            answerSeqs.push(null);
          }
        }
        client.setOperator(accountId, agentKey);
        console.log(`${m.market}: ${answerSeqs.filter((x) => x !== null).length} of ${m.personas.length} personas submitted their own answers`);
      }
      // 2. All answers with the context they saw, then the forecast with their hash and sequence numbers.
      const answersSeq = Number(await submit(client, topicId, m.answers));
      const seq = await submit(client, topicId, m.forecast(answersSeq, answerSeqs));
      console.log(`${m.market}: forecast for ${new Date(start * 1000).toISOString()} committed on ${topicId} as sequence ${seq} (answers ${answersSeq})`);
    }
  } finally {
    client.close();
  }
}

async function score({ dryRun }) {
  const { mirror, calibration } = setup();
  const now = Date.now() / 1000;
  const record = await readAll(mirror);
  const bt = JSON.parse(readFileSync(`${root}data/backtest/windows.json`, "utf8")).markets;
  const momentumThresholds = Object.fromEntries(Object.entries(bt).map(([m, v]) => [m, v.calibration.momentum]));
  const scored = new Set(record.filter((m) => m.type === "score").map((m) => key(m.topic, m.forecast)));
  const due = record.filter((m) => m.type === "forecast" && !scored.has(key(m.topic, m.seq)) && m.end + SCORE_DELAY <= now);
  if (!due.length) {
    console.log("nothing to score");
    return;
  }
  const client = dryRun ? null : clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY").client;
  try {
    for (const f of due) {
      const cal = calibration.markets[f.market];
      if (f.calibration !== calibration.version) console.log(`note: forecast ${f.seq} used calibration ${f.calibration}, scoring with ${calibration.version}`);
      const bars = await liveBars(f.market, f.start - 86400, f.end);
      const o = outcome(bars, f.start);
      const a = actual(o, cal);
      const b = baselines(outcome(bars, f.start - WINDOW), cal, momentumThresholds[f.market]);
      const text = scoreMessage({
        market: f.market,
        forecastSeq: Number(f.seq),
        windowStart: f.start,
        windowEnd: f.end,
        outcome: o,
        actualDirection: a.direction,
        actualBand: a.band,
        directionHit: a.direction === f.direction,
        bandHit: a.band === f.band,
        onTime: consensusSeconds(f.consensusTimestamp) < f.start,
        baselines: b,
      });
      if (dryRun) console.log(text);
      else console.log(`${f.market}: forecast ${f.seq} on ${f.topic} scored as sequence ${await submit(client, f.topic, text)}`);
    }
  } finally {
    client?.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...args] = process.argv.slice(2);
  const opts = { dryRun: args.includes("--dry-run") };
  if (cmd === "forecast") await forecast(opts);
  else if (cmd === "score") await score(opts);
  else console.log("usage: node twin/live.mjs forecast|score [--dry-run]");
}
