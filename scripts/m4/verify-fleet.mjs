// M4: resolves the whole morado.eth fleet through the ENS Universal Resolver with ensjs and checks every
// record against the repo's data (site/app/crowd.json, the persona text, data/sepolia.json).
// Usage: SEPOLIA_RPC_URL=... SITE_URL=https://trymorado.vercel.app node scripts/m4/verify-fleet.mjs
import { readFileSync } from "node:fs";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { addEnsContracts } from "@ensdomains/ensjs";
import { getRecords } from "@ensdomains/ensjs/public";

const root = new URL("../..", import.meta.url).pathname;
const site = process.env.SITE_URL ?? "https://trymorado.vercel.app";
const dep = JSON.parse(readFileSync(`${root}data/sepolia.json`, "utf8")).ens;
const crowd = JSON.parse(readFileSync(`${root}site/app/crowd.json`, "utf8")).markets;
const avatar = readFileSync(`${root}brand/avatar.datauri.txt`, "utf8").trim();
const client = createPublicClient({ chain: addEnsContracts(sepolia), transport: http(process.env.SEPOLIA_RPC_URL) });

let bad = 0;
const check = (name, ok, what) => {
  if (!ok) (bad++, console.log(`FAIL ${name}: ${what}`));
};
const get = async (name, texts) => {
  const r = await getRecords(client, { name, texts });
  return { resolver: r.resolverAddress?.toLowerCase(), t: Object.fromEntries(r.texts.map((x) => [x.key, x.value])) };
};

const root_ = await get("morado.eth", ["avatar"]);
check("morado.eth", root_.resolver === dep.rootResolver.toLowerCase(), `resolver ${root_.resolver}`);
check("morado.eth", root_.t.avatar === avatar, "avatar");
let n = 1;
for (const [m, c] of Object.entries(crowd)) {
  const name = `${m}.morado.eth`;
  const r = await get(name, ["agent-context", "agent-endpoint[web]", "url", "latest-forecast", "avatar"]);
  n++;
  check(name, r.resolver === dep.marketResolver.toLowerCase(), `resolver ${r.resolver}`);
  check(name, r.t["agent-endpoint[web]"] === `${site}/market/${m}`, "agent-endpoint[web]");
  check(name, r.t.url === `${site}/market/${m}`, "url");
  check(name, r.t.avatar === avatar, "avatar");
  check(name, (r.t["agent-context"] ?? "").length > 40, "agent-context");
  const lf = JSON.parse(r.t["latest-forecast"] ?? "null");
  check(name, lf && lf.topic && Number.isInteger(lf.seq), "latest-forecast");
  console.log(`${name}: resolver ok, latest-forecast seq ${lf?.seq}`);
  for (const p of c.personas) {
    const pn = `${p.label}.${m}.morado.eth`;
    const q = await get(pn, ["description", "volume-share", "stats", "agent-endpoint[web]"]);
    n++;
    check(pn, q.resolver === dep.personaResolver.toLowerCase(), `resolver ${q.resolver}`);
    check(pn, q.t.description === p.description, "description");
    check(pn, q.t["agent-endpoint[web]"] === `${site}/personas/${m}/${p.label}`, "agent-endpoint[web]");
    check(pn, JSON.parse(q.t.stats ?? "{}").id === p.id, "stats");
    check(pn, /^\d+(\.\d+)?%$/.test(q.t["volume-share"] ?? ""), "volume-share");
  }
  console.log(`${c.personas.length} ${m} personas checked`);
}
console.log(`${n} names resolved, ${bad} failures`);
process.exit(bad ? 1 : 0);
