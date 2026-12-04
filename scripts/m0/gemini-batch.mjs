// M0 check 3: confirm the Gemini model ID and that one batched call returns valid JSON for 40 personas.
// The 40 persona cards here are synthetic M0 test inputs, not Morado personas (those come from wallets at M1).
// Usage: GEMINI_API_KEY=... node scripts/m0/gemini-batch.mjs            (lists flash models)
//        GEMINI_API_KEY=... GEMINI_MODEL=<id> node scripts/m0/gemini-batch.mjs
const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error("GEMINI_API_KEY is not set");
const BASE = "https://generativelanguage.googleapis.com/v1beta";
const headers = { "content-type": "application/json", "x-goog-api-key": key };

const list = await (await fetch(`${BASE}/models?pageSize=1000`, { headers })).json();
const flash = (list.models ?? [])
  .filter((m) => m.name.includes("flash") && m.supportedGenerationMethods?.includes("generateContent"))
  .map((m) => ({ id: m.name.replace("models/", ""), displayName: m.displayName, inputTokenLimit: m.inputTokenLimit }));
const model = process.env.GEMINI_MODEL;
if (!model) {
  console.log(JSON.stringify({ flashModels: flash }, null, 2));
  process.exit(0);
}
if (!flash.some((m) => m.id === model)) throw new Error(`${model} is not in the model list`);

const personas = Array.from({ length: 40 }, (_, i) => ({
  id: `p${String(i + 1).padStart(2, "0")}`,
  volumeShare: Number((1 / 40).toFixed(4)),
  tradesPerDay: 1 + (i % 9),
  medianSizeUsd: 100 * (1 + (i % 7)),
  buyShareAfterDrop: Number(((i * 37) % 100 / 100).toFixed(2)),
  sellShareAfterRise: Number(((i * 53) % 100 / 100).toFixed(2)),
}));
const context = { return1h: -0.021, return6h: -0.034, return24h: -0.05, volumeVs7d: 1.8 };

const schema = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      id: { type: "STRING" },
      action: { type: "STRING", enum: ["buy", "sell", "hold"] },
      intensity: { type: "NUMBER" },
      reason: { type: "STRING" },
    },
    required: ["id", "action", "intensity", "reason"],
  },
};
const prompt = `You simulate ${personas.length} trader personas. Each card is real-style trading statistics for one group.
Market context for the next 6 hours: ${JSON.stringify(context)}.
For every persona, answer action (buy, sell or hold), intensity from 0 to 1, and a one-line reason grounded in its statistics.
Return exactly one entry per persona id.
Personas: ${JSON.stringify(personas)}`;

const started = Date.now();
const res = await fetch(`${BASE}/models/${model}:generateContent`, {
  method: "POST",
  headers,
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
  }),
});
const body = await res.json();
if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body.error ?? body)}`);
const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
const answers = JSON.parse(text);
const ids = new Set(answers.map((a) => a.id));
const valid =
  answers.length === 40 &&
  personas.every((p) => ids.has(p.id)) &&
  answers.every((a) => ["buy", "sell", "hold"].includes(a.action) && a.intensity >= 0 && a.intensity <= 1 && a.reason);
console.log(
  JSON.stringify(
    { model, modelVersion: body.modelVersion, ms: Date.now() - started, answers: answers.length, valid, usage: body.usageMetadata, sample: answers.slice(0, 3) },
    null,
    2,
  ),
);
if (!valid) process.exit(1);
