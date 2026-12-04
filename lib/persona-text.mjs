// Persona labels and descriptions: the writer model's output (data/<market>/persona-text.json) with the
// reviewed overrides (data/persona-text.overrides.json) applied. ENS labels and the site read only this.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const root = new URL("..", import.meta.url).pathname;
const LABEL = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DASHES = /[\u2013\u2014]/;

export function statsHash(p) {
  return createHash("sha256").update(JSON.stringify([p.kind, p.wallets, p.trades, p.volumeShare, p.stats])).digest("hex").slice(0, 16);
}

// entries: Map of `${market}:${id}` to { key, label, description }.
export function validate(market, entries, personas) {
  const errors = [];
  const seen = new Set();
  for (const p of personas) {
    const e = entries.get(`${market}:${p.id}`);
    if (!e) {
      errors.push(`${market}:${p.id} missing`);
      continue;
    }
    if (!LABEL.test(e.label) || e.label.length < 3 || e.label.length > 32) errors.push(`${market}:${p.id} bad label ${e.label}`);
    if (seen.has(e.label)) errors.push(`${market}:${p.id} duplicate label ${e.label}`);
    seen.add(e.label);
    const sentences = e.description.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
    if (sentences.length !== 2) errors.push(`${market}:${p.id} has ${sentences.length} sentences`);
    if (DASHES.test(e.description) || DASHES.test(e.label)) errors.push(`${market}:${p.id} contains an en or em dash`);
  }
  return errors;
}

const readJson = (f) => JSON.parse(readFileSync(`${root}${f}`, "utf8"));

// Returns { [id]: { label, description, overridden } } for the live personas of a market.
export function personaText(market) {
  const personas = readJson(`data/${market}/personas.json`).personas;
  const written = readJson(`data/${market}/persona-text.json`).personas;
  const overrides = readJson("data/persona-text.overrides.json")[market] ?? {};
  const entries = new Map();
  const out = {};
  for (const p of personas) {
    const w = written[p.id];
    if (!w) throw new Error(`${market}:${p.id} has no written text`);
    if (w.statsHash !== statsHash(p)) throw new Error(`${market}:${p.id} stats changed since its text was written`);
    const o = overrides[p.id] ?? {};
    const e = { label: o.label ?? w.label, description: (o.description ?? w.description).trim(), overridden: Boolean(o.label || o.description) };
    entries.set(`${market}:${p.id}`, e);
    out[p.id] = e;
  }
  for (const id of Object.keys(overrides)) if (!out[id]) throw new Error(`override for unknown persona ${market}:${id}`);
  const errors = validate(market, entries, personas);
  if (errors.length) throw new Error(errors.join("\n"));
  return out;
}
