// Writes the facts block (lib/facts.mjs) into README.md and JUDGES.md from this repository's data.
//   node scripts/facts.mjs          rewrite both blocks
import { readFileSync, writeFileSync } from "node:fs";
import { factsBlock, replaceBlock } from "../lib/facts.mjs";
import { inputHashes } from "../lib/input-hashes.mjs";

const root = new URL("..", import.meta.url).pathname;
const block = factsBlock({ accounts: JSON.parse(readFileSync(`${root}data/persona-accounts.json`)), hashes: inputHashes(root) });
for (const f of ["README.md", "JUDGES.md"]) writeFileSync(`${root}${f}`, replaceBlock(readFileSync(`${root}${f}`, "utf8"), block));
console.log("facts block written to README.md and JUDGES.md");
