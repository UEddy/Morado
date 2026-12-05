// The facts at the top of README.md and JUDGES.md, read from data so they cannot drift.
// Static facts (the persona signers and the input hashes) come from files in this repository and are written into
// the README and JUDGES blocks by `node scripts/facts.mjs`; test/facts.test.mjs fails if a block no longer matches.
// Live counts (forecasts sealed, windows scored, persona accounts that have signed, HCS messages) change every run,
// so the blocks show them as an image the site draws from the mirror node on each request (/api/facts).
import { TOPICS } from "../ledger/topics.mjs";
import { ASK } from "../ledger/ask-config.mjs";

export const SITE = "https://trymorado.vercel.app";
export const INPUTS = { topic: "0.0.11734017", seq: 1, commit: "b38c839" };

export function personaSigners(accounts) {
  const per = Object.fromEntries(Object.entries(accounts.accounts).map(([m, a]) => [m, Object.values(a)]));
  return { total: Object.values(per).flat().length, eth: per.eth.length, hbar: per.hbar.length, ids: Object.values(per).flat() };
}

// The markdown block between <!-- facts:start --> and <!-- facts:end -->.
export function factsBlock({ accounts, hashes }) {
  const s = personaSigners(accounts);
  const h = (x) => `\`${x}\``;
  return [
    "<!-- facts:start -->",
    `[![Live from Hedera: forecasts sealed before their window, windows scored, persona accounts that signed their own answers, and HCS messages on Morado's topics](${SITE}/api/facts)](${SITE}/api/facts?format=json)`,
    "",
    "| Read from data | |",
    "|---|---|",
    `| Live record | The image above is drawn from the Hedera mirror node on each view ([JSON](${SITE}/api/facts?format=json)): forecasts sealed before their window, windows scored, and every message on Morado's ${TOPICS.length + 1} HCS topics. HCS messages cannot be edited or deleted, and none of these topics has an admin key. |`,
    `| Signers | ${s.total} persona accounts (${s.eth} ETH, ${s.hbar} HBAR), each signing its own answer on topic ${TOPICS.at(-1).id}, listed in [\`data/persona-accounts.json\`](data/persona-accounts.json) |`,
    `| Input hashes (SHA-256) | ETH swaps ${h(hashes.swaps.eth.sha256)} (${hashes.swaps.eth.files} daily files); HBAR swaps ${h(hashes.swaps.hbar.sha256)} (${hashes.swaps.hbar.files} daily files); persona cards ${Object.entries(hashes.cards).map(([f, x]) => `${f.replace("data/", "")} ${h(x.slice(0, 16))}`).join(", ")} (first 16 of 64 hex). Sealed in [message ${INPUTS.seq} on ${INPUTS.topic}](https://hashscan.io/testnet/topic/${INPUTS.topic}/message/${INPUTS.seq}) at commit ${INPUTS.commit}; \`node scripts/verify-inputs.mjs\` recomputes them |`,
    "<!-- facts:end -->",
  ].join("\n");
}

export function replaceBlock(text, block) {
  const a = text.indexOf("<!-- facts:start -->"), b = text.indexOf("<!-- facts:end -->");
  if (a < 0 || b < 0) throw new Error("no facts block");
  return text.slice(0, a) + block + text.slice(b + "<!-- facts:end -->".length);
}

// Live counts from the mirror node: every message on the forecast topics and the Ask topic.
async function scan(mirror, topic, fetchFn) {
  const out = [];
  let url = `${mirror}/api/v1/topics/${topic}/messages?limit=100&order=asc`;
  while (url) {
    const r = await (await fetchFn(url)).json();
    if (!r.messages) throw new Error(`mirror node: no messages for ${topic}`);
    out.push(...r.messages);
    url = r.links?.next ? `${mirror}${r.links.next}` : null;
  }
  return out;
}

export async function liveFacts(mirror, accounts, fetchFn = fetch) {
  const ids = [...TOPICS.map((t) => t.id), ASK.topic];
  const msgs = await Promise.all(ids.map((id) => scan(mirror, id, fetchFn)));
  const personas = new Set(personaSigners(accounts).ids);
  const signed = new Set();
  let forecasts = 0, late = 0, scored = 0;
  msgs.slice(0, TOPICS.length).flat().forEach((m) => {
    if (personas.has(m.payer_account_id)) signed.add(m.payer_account_id);
    if (m.chunk_info && m.chunk_info.total > 1) return;
    try {
      const d = JSON.parse(Buffer.from(m.message, "base64").toString());
      // Counted as sealed before its window only if its consensus time is before the window's start.
      if (d.type === "forecast") Number(String(m.consensus_timestamp).split(".")[0]) < d.start ? forecasts++ : late++;
      if (d.type === "score") scored++;
    } catch {}
  });
  return { forecasts, late, scored, signers: signed.size, personas: personas.size, messages: msgs.reduce((a, x) => a + x.length, 0), topics: ids, readAt: new Date().toISOString() };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
export function factsSvg(f) {
  const rows = f
    ? [
        [f.forecasts, "forecasts sealed on Hedera before their window"],
        ...(f.late ? [[f.late, "forecasts sealed after their window opened"]] : []),
        [f.scored, "windows scored against what the pool did"],
        [`${f.signers} of ${f.personas}`, "persona accounts have signed their own answers"],
        [f.messages, `HCS messages on ${f.topics.length} topics, none editable`],
      ]
    : [["", "The Hedera mirror node did not answer; no number is shown rather than an old one."]];
  const h = 36 + rows.length * 30;
  const lines = rows
    .map(([n, t], i) => `<text x="20" y="${58 + i * 30}" class="n">${esc(n)}</text><text x="${f ? 150 : 20}" y="${58 + i * 30}" class="t">${esc(t)}</text>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${h}" viewBox="0 0 640 ${h}" role="img" aria-label="Morado live record">
<style>.k{font:600 12px ui-monospace,Menlo,monospace;fill:#8a8a96;letter-spacing:.08em}.n{font:600 18px ui-monospace,Menlo,monospace;fill:#8a8a96}.t{font:14px -apple-system,Segoe UI,Helvetica,Arial,sans-serif;fill:#6b6b78}</style>
<rect x=".5" y=".5" width="639" height="${h - 1}" rx="10" fill="none" stroke="#8a8a96" stroke-opacity=".4"/>
<text x="20" y="26" class="k">LIVE FROM THE HEDERA MIRROR NODE${f ? `, ${esc(f.readAt.slice(0, 16).replace("T", " "))} UTC` : ""}</text>${lines}
</svg>`;
}
