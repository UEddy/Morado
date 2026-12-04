// The only path to the model. Every request is counted per model per Pacific day in
// data/model-usage.json before it is sent, and refused once the model reaches the daily cap (18 of 20).
// Requests are spaced to stay under 5 per minute. Nothing retries automatically.
import { readFileSync, writeFileSync } from "node:fs";

const USAGE_FILE = new URL("../data/model-usage.json", import.meta.url);
const BASE = "https://generativelanguage.googleapis.com/v1beta";
const MIN_SPACING_MS = 13_000; // 5 requests per minute, with margin
const TIMEOUT_MS = 180_000; // a hung request is abandoned (it still counts against the day)

export const MODELS = {
  forecast: "gemini-3.6-flash", // live forecasts and the backtest
  writer: "gemini-3.8-flash", // persona descriptions, ENS labels, Ask the twin
};

export function pacificDay(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(d);
}

export function readUsage() {
  return JSON.parse(readFileSync(USAGE_FILE, "utf8"));
}

export function usedToday(model, usage = readUsage()) {
  return usage.days[pacificDay()]?.[model] ?? 0;
}

function reserve(model) {
  const usage = readUsage();
  const day = pacificDay();
  const used = usage.days[day]?.[model] ?? 0;
  if (used >= usage.dailyCap) throw new Error(`${model}: ${used} of ${usage.dailyCap} requests already used on ${day}; refusing`);
  usage.days[day] = { ...(usage.days[day] ?? {}), [model]: used + 1 };
  writeFileSync(USAGE_FILE, JSON.stringify(usage, null, 2) + "\n");
  return used + 1;
}

let lastCall = 0;

// Sends one generateContent request with a JSON response schema and returns the parsed JSON.
export async function generateJson(model, prompt, schema, { temperature = 0.2 } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  if (!Object.values(MODELS).includes(model)) throw new Error(`model ${model} is not one of the pinned models`);
  const wait = lastCall + MIN_SPACING_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const n = reserve(model);
  lastCall = Date.now();
  const res = await fetch(`${BASE}/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${model} request ${n} today failed: ${res.status} ${JSON.stringify(body.error ?? body).slice(0, 300)}`);
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  return { json: JSON.parse(text), modelVersion: body.modelVersion, usage: body.usageMetadata, requestNumberToday: n };
}
