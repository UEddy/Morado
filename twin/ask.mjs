// Ask the twin (plan 5.2, section 8): the crowd of one market answers a scenario against the market as of the
// latest sealed answers on HCS. Pure: shared by the preset generator (cloud) and the site's /api/ask route,
// so a preset and a free-text question are asked exactly the same way. Model: gemini-3.8-flash only.
import { aggregate, answerSchema, classifyBand, classifyDirection, prompt } from "./core.mjs";

export const ASK_MODEL = "gemini-3.8-flash";
export const MAX_SCENARIO = 240;
export const NAMES = { eth: "ETH/USDC, Uniswap v3 0.05%, Ethereum", hbar: "HBAR/USDC, SaucerSwap V2 0.15%, Hedera" };

export const cleanScenario = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_SCENARIO);
export const cacheKey = (market, s) => `${market}:${cleanScenario(s).toLowerCase().replace(/[^a-z0-9%$.+-]+/g, " ").trim()}`;

// questions: [{ key, market, scenario, ctx }]; crowd: { [market]: personas[] } (each with id and stats).
export function askPrompt(crowd, questions) {
  const crowds = Object.fromEntries([...new Set(questions.map((q) => q.market))].map((m) => [m, { name: NAMES[m], personas: crowd[m] }]));
  return prompt(
    crowds,
    questions.map((q) => ({ key: q.key, market: q.market, ctx: { ...q.ctx, scenario: `Suppose this happens now: ${q.scenario}` } })),
    { withReasons: true },
  );
}
export const askSchema = () => answerSchema(true);

// Model output for one question -> the crowd's answers and the twin's call, calibrated as the live forecasts are.
export function finish(personas, json, key, cal) {
  const ids = new Set(personas.map((p) => p.id));
  const seen = new Set();
  const answers = json
    .filter((a) => a.question === key && ids.has(a.persona) && !seen.has(a.persona) && seen.add(a.persona))
    .map((a) => ({ id: a.persona, action: a.action, intensity: Math.round(Math.max(0, Math.min(1, a.intensity)) * 100) / 100, reason: String(a.reason ?? "").slice(0, 200) }));
  const raw = aggregate(personas, answers.map((a) => ({ persona: a.id, action: a.action, intensity: a.intensity })));
  return {
    answers,
    pressure: Math.round(raw.pressure * 1e4) / 1e4,
    strongShare: Math.round(raw.strongShare * 1e4) / 1e4,
    coverage: Math.round(raw.coverage * 1e4) / 1e4,
    direction: classifyDirection(raw.pressure - cal.twin.center, cal.twin.direction),
    band: classifyBand(raw.strongShare, cal.twin.band),
  };
}
