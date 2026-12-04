// Verify the inputs: recomputes the SHA-256 hashes of the swap datasets and the persona cards from this checkout
// and compares them with the newest "inputs" message on Hedera (read from the mirror node).
//   node scripts/verify-inputs.mjs          exits 1 on any mismatch
// For an exact check, use the commit the message names:  git checkout <commit>  first.
import { execSync } from "node:child_process";
import { inputHashes } from "../lib/input-hashes.mjs";
import { readAll } from "../ledger/topics.mjs";

const root = new URL("..", import.meta.url).pathname;
const local = inputHashes(root);
const rec = (await readAll("https://testnet.mirrornode.hedera.com")).filter((m) => m.type === "inputs");
const m = rec.at(-1);
if (!m) {
  console.log("no inputs message on Hedera yet");
  process.exit(1);
}
let head = "";
try {
  head = execSync("git rev-parse HEAD", { cwd: root }).toString().trim();
} catch {}
console.log(`message ${m.seq} on topic ${m.topic}, commit ${m.commit}${head && head !== m.commit ? ` (this checkout is ${head.slice(0, 7)}; \`git checkout ${m.commit.slice(0, 7)}\` for an exact check)` : ""}`);
let bad = 0;
const check = (name, mine, theirs) => {
  const ok = mine === theirs;
  if (!ok) bad++;
  console.log(`${ok ? "match   " : "MISMATCH"} ${name} ${mine}`);
};
for (const k of ["eth", "hbar"]) check(`${k} swaps (${local.swaps[k].files} files, ${local.swaps[k].from} to ${local.swaps[k].to})`, local.swaps[k].sha256, m.swaps?.[k]?.sha256);
for (const [f, h] of Object.entries(local.cards)) check(f, h, m.cards?.[f]);
process.exit(bad ? 1 : 0);
