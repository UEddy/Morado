// Ask the twin's public record: every free-text answer and every preset, sealed on their own HCS topic,
// separate from the forecast record. No dependencies, so the site, the jobs and the tests share it.
import { assemble } from "./messages.mjs";
import { ASK } from "./ask-config.mjs";

export { ASK };
export const FREE_PER_DAY = 18; // free-text model answers a Pacific day; seals never exceed it
export const MIN_BALANCE_TINYBAR = 100_000_000; // 1 HBAR: below this, answer but skip the seal
const MIRROR = { testnet: "https://testnet.mirrornode.hedera.com", mainnet: "https://mainnet.mirrornode.hedera.com" };
export const askMirror = () => MIRROR[ASK.network];
// HashScan has no page per topic sequence number: a message is found by its consensus timestamp, as a
// transaction. Without one, the Ask topic page.
export const hashscanAsk = (consensusTimestamp) =>
  consensusTimestamp ? `https://hashscan.io/${ASK.network}/transaction/${consensusTimestamp}` : `https://hashscan.io/${ASK.network}/topic/${ASK.topic}`;

// One question and the crowd's whole answer. `kind` comes first so a cap check can read it from the first chunk.
// Usually several chunks; its sequence number is the first chunk's.
export function askMessage({ kind, preset, generatedAt, market, question, at, asOf, contextSeq, model, modelVersion, direction, band, pressure, strongShare, answers }) {
  if (kind !== "free" && kind !== "preset") throw new Error("kind must be free or preset");
  return JSON.stringify({
    type: "ask",
    kind,
    v: 1,
    ...(preset ? { preset, generatedAt } : {}),
    market,
    question,
    at,
    asOf,
    contextSeq,
    model,
    ...(modelVersion ? { modelVersion } : {}),
    direction,
    band,
    pressure,
    strong: strongShare,
    answers: answers.map((a) => [a.id, a.action, a.intensity, a.reason]),
  });
}

// Midnight in Los Angeles, as Unix seconds: the same day Google counts model requests by.
export function pacificDayStart(ms = Date.now()) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offset = Math.round((local - Math.floor(ms / 1000) * 1000) / 60_000) * 60_000;
  return (Date.UTC(+p.year, +p.month - 1, +p.day) - offset) / 1000;
}

async function rows(path, pages = 10) {
  const out = [];
  let next = path;
  for (let i = 0; next && i < pages; i++) {
    const res = await fetch(askMirror() + next, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) throw new Error(`${res.status} reading ${ASK.topic}`);
    const page = await res.json();
    out.push(...page.messages);
    next = page.links?.next ?? null;
  }
  return out;
}

// Free-text seals since `since` (Unix seconds), counted from first chunks on the mirror node, so the cap
// holds across server instances.
export async function freeSealsSince(since) {
  const r = await rows(`/api/v1/topics/${ASK.topic}/messages?timestamp=gte:${since}.000000000&limit=100&order=asc`);
  return r.filter((m) => (m.chunk_info?.number ?? 1) === 1 && Buffer.from(m.message, "base64").toString("utf8").startsWith('{"type":"ask","kind":"free"')).length;
}

export async function balanceTinybar(accountId) {
  const res = await fetch(`${askMirror()}/api/v1/accounts/${accountId}?transactions=false`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} reading ${accountId}`);
  return (await res.json()).balance?.balance ?? 0;
}

// Every message on the Ask topic, joined from its chunks.
export async function readAsk() {
  return assemble(await rows(`/api/v1/topics/${ASK.topic}/messages?limit=100&order=asc`, 50)).filter((m) => m.type === "ask");
}

// Preset id -> its seal, for one generation of the presets.
export function presetSeals(record, generatedAt) {
  const out = {};
  for (const m of record) if (m.kind === "preset" && m.generatedAt === generatedAt && !out[m.preset]) out[m.preset] = { seq: m.seq, at: m.consensusTimestamp };
  return out;
}
