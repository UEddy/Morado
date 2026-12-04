// SHA-256 hashes of Morado's inputs, so anyone can check that the swaps and persona cards the twin was built from
// are the ones on the record. Recomputable with plain tools:
//   cd data/eth/swaps && sha256sum *.csv.gz | sha256sum       (and the same in data/hbar/swaps)
//   sha256sum data/eth/personas.json data/hbar/personas.json data/eth/persona-text.json data/hbar/persona-text.json
// A dataset hash is the SHA-256 of its `sha256sum` listing: one "<hash>  <file>\n" line per daily file, in name order.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

const sha = (buf) => createHash("sha256").update(buf).digest("hex");

// One market's swap files (data/<market>/swaps/*.csv.gz).
export function datasetHash(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".csv.gz")).sort();
  const listing = files.map((f) => `${sha(readFileSync(`${dir}/${f}`))}  ${f}\n`).join("");
  return { files: files.length, from: files[0]?.replace(".csv.gz", ""), to: files.at(-1)?.replace(".csv.gz", ""), sha256: sha(listing) };
}

// The persona cards: per market, the persona statistics file the twin reads and the reviewed names and descriptions.
export const CARD_FILES = ["data/eth/personas.json", "data/hbar/personas.json", "data/eth/persona-text.json", "data/hbar/persona-text.json"];

export function inputHashes(root) {
  return {
    swaps: { eth: datasetHash(`${root}data/eth/swaps`), hbar: datasetHash(`${root}data/hbar/swaps`) },
    cards: Object.fromEntries(CARD_FILES.map((f) => [f, sha(readFileSync(`${root}${f}`))])),
  };
}
