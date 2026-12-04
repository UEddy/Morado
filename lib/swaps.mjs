// Swap files: one gzipped CSV per market per UTC day in data/<market>/swaps/YYYY-MM-DD.csv.gz.
// side is from the trader's view of the base asset (HBAR or ETH): buy or sell.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";

export const COLUMNS = ["ts", "tx", "log_index", "wallet", "side", "usdc", "base", "price"];

export function swapPath(root, market, day) {
  return join(root, "data", market, "swaps", `${day}.csv.gz`);
}

export function writeSwaps(file, rows) {
  mkdirSync(dirname(file), { recursive: true });
  const lines = [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => r[c]).join(","))];
  writeFileSync(file, gzipSync(lines.join("\n") + "\n", { level: 9 }));
}

export function readSwaps(file) {
  const [header, ...lines] = gunzipSync(readFileSync(file)).toString("utf8").trim().split("\n");
  const cols = header.split(",");
  return lines.map((l) => {
    const v = l.split(",");
    const r = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
    r.ts = Number(r.ts);
    r.log_index = Number(r.log_index);
    r.usdc = Number(r.usdc);
    r.base = Number(r.base);
    r.price = Number(r.price);
    return r;
  });
}

export function listDays(root, market) {
  const dir = join(root, "data", market, "swaps");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".csv.gz")).map((f) => f.slice(0, 10)).sort();
}

export function utcDays(endExclusive, count) {
  const days = [];
  const end = Date.UTC(endExclusive.getUTCFullYear(), endExclusive.getUTCMonth(), endExclusive.getUTCDate());
  for (let i = count; i >= 1; i--) days.push(new Date(end - i * 86400000).toISOString().slice(0, 10));
  return days;
}
