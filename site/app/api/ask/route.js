// Ask the twin, free text. Calls gemini-3.8-flash only, with GEMINI_ASK_API_KEY: a key from its own AI Studio
// project, so public questions can never touch the forecast quota (Google counts limits per project).
// Presets never reach this route's model call: they are precomputed in presets.json.
// Limits, per server instance and in memory: answers cached by question, a few new questions an hour per
// visitor, at most FREE_PER_DAY a Pacific day, and a pause after Google answers 429. Every failure returns state
// "resting", never an error page. Each new model answer is sealed on the Ask topic (site/lib/ask-seal.js); a
// cached repeat returns the first answer's seal and writes nothing.
import crowd from "../../crowd.json";
import presets from "../../ask/presets.json";
import calibration from "../../../../data/calibration.json";
import { ASK_MODEL, askPrompt, askSchema, cacheKey, cleanScenario, finish } from "../../../../twin/ask.mjs";
import { latest } from "../../../lib/record";
import { sealFree } from "../../../lib/ask-seal";
import { FREE_PER_DAY, pacificDayStart } from "../../../../ledger/ask.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const CACHE_MAX = 200;
const PER_VISITOR_HOUR = 3;
const NEW_PER_HOUR = 6; // whole instance; Google's own daily limit on the Ask project is the hard stop
const REST_AFTER_429_MS = 30 * 60 * 1000;

const presetAnswers = new Map(); // cacheKey -> precomputed preset
const cache = new Map(); // cacheKey -> live result, oldest evicted first
const visitors = new Map(); // ip -> [timestamps]
let recent = []; // timestamps of model calls
let restingUntil = 0;
let today = { day: 0, n: 0 }; // model calls this Pacific day

for (const p of presets.presets) presetAnswers.set(cacheKey(p.market, p.scenario), { ...p, source: "preset" });

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const resting = (reason) => json({ state: "resting", reason });

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ state: "invalid", reason: "Send a market and a scenario." }, 400);
  }
  const market = body?.market;
  const scenario = cleanScenario(body?.scenario);
  if (!crowd.markets[market]) return json({ state: "invalid", reason: "Pick ETH/USDC or HBAR/USDC." }, 400);
  if (scenario.length < 8) return json({ state: "invalid", reason: "Describe the scenario in a few more words." }, 400);

  const key = cacheKey(market, scenario);
  const hit = presetAnswers.get(key) ?? cache.get(key);
  if (hit) return json({ state: "answered", cached: true, ...hit });

  const now = Date.now();
  if (now < restingUntil) return resting("rate");
  const apiKey = process.env.GEMINI_ASK_API_KEY;
  if (!apiKey) return resting("offline");
  recent = recent.filter((t) => now - t < 3600_000);
  if (recent.length >= NEW_PER_HOUR) return resting("rate");
  const day = pacificDayStart(now);
  if (today.day !== day) today = { day, n: 0 };
  if (today.n >= FREE_PER_DAY) return resting("rate");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const mine = (visitors.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (mine.length >= PER_VISITOR_HOUR) return resting("visitor");

  const rec = await latest();
  const sealed = rec.ok ? rec.markets[market]?.answers : null;
  if (!sealed?.context) return resting("context");

  recent.push(now);
  today.n++;
  visitors.set(ip, [...mine, now]);
  if (visitors.size > 5000) visitors.clear();
  const personas = crowd.markets[market].personas;
  const qkey = "ask";
  try {
    const res = await fetch(`${BASE}/models/${ASK_MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: askPrompt({ [market]: personas }, [{ key: qkey, market, scenario, ctx: sealed.context }]) }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: askSchema(), temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (res.status === 429) {
      restingUntil = Date.now() + REST_AFTER_429_MS;
      return resting("rate");
    }
    if (!res.ok) return resting("model");
    const out = await res.json();
    const text = out.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const r = finish(personas, JSON.parse(text), qkey, calibration.markets[market]);
    if (r.coverage < 0.95) return resting("model");
    const answer = { market, scenario, asOf: sealed.asOf, contextSeq: sealed.seq, model: ASK_MODEL, modelVersion: out.modelVersion, ...r, source: "live" };
    const result = { ...answer, seal: await sealFree(answer) };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, result);
    return json({ state: "answered", cached: false, ...result });
  } catch {
    return resting("model");
  }
}
