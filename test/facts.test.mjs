import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { factsBlock, factsSvg, liveFacts } from "../lib/facts.mjs";
import { inputHashes } from "../lib/input-hashes.mjs";

const root = new URL("..", import.meta.url).pathname;
const accounts = JSON.parse(readFileSync(`${root}data/persona-accounts.json`));

test("the facts blocks in README.md and JUDGES.md match the repository's data (run node scripts/facts.mjs)", () => {
  const block = factsBlock({ accounts, hashes: inputHashes(root) });
  for (const f of ["README.md", "JUDGES.md"]) assert.ok(readFileSync(`${root}${f}`, "utf8").includes(block), `${f} facts block is out of date`);
  assert.match(block, /\| Signers \| 32 persona accounts \(20 ETH, 12 HBAR\)/);
});

test("live facts count forecasts, scores, persona signers and every message, paging the mirror node", async () => {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
  const persona = accounts.accounts.eth["high-volume-traders"];
  const pages = {
    "/api/v1/topics/0.0.11726504/messages?limit=100&order=asc": { messages: [{ payer_account_id: "0.0.11724667", message: enc({ type: "forecast", start: 200 }), consensus_timestamp: "100.5" }, { payer_account_id: "0.0.11724667", message: enc({ type: "forecast", start: 200 }), consensus_timestamp: "300.1" }], links: { next: "/next" } },
    "/next": { messages: [{ payer_account_id: "0.0.11724667", message: enc({ type: "score" }) }], links: {} },
    "/api/v1/topics/0.0.11734017/messages?limit=100&order=asc": { messages: [{ payer_account_id: persona, message: enc({ type: "persona" }) }, { payer_account_id: "0.0.11724667", message: "x", chunk_info: { total: 2 } }], links: {} },
    "/api/v1/topics/0.0.11733977/messages?limit=100&order=asc": { messages: [{ payer_account_id: "0.0.11733975", message: enc({ type: "ask" }) }], links: {} },
  };
  const f = await liveFacts("https://m", accounts, async (u) => ({ json: async () => pages[u.replace("https://m", "")] }));
  assert.deepEqual([f.forecasts, f.late, f.scored, f.signers, f.personas, f.messages], [1, 1, 1, 1, 32, 6]);
  assert.match(factsSvg(f), /sealed after their window opened/);
  assert.match(factsSvg(f), /1 of 32/);
  assert.match(factsSvg(null), /did not answer/);
});
