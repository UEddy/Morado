// Discovers the crowd from ENS alone (plan 5.6): no persona or market is listed in code. It starts at ENSv2's
// .eth registry on Sepolia, finds morado.eth's subregistry, reads every label registered there (markets),
// then every label under each market's subregistry (personas), and resolves each name's text records
// through the Universal Resolver with ensjs. A name without the market or persona records is skipped.
import { parseAbi, parseAbiItem } from "viem";
import { getRecords } from "@ensdomains/ensjs/public";
import { client } from "./sepolia";

export const ROOT = "morado.eth";
const ETH_REGISTRY = "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4"; // ENSv2 ETHRegistry, Sepolia
const FROM_BLOCK = 12269000n; // morado.eth was registered after this block; logs are read from here
const registryAbi = parseAbi(["function getSubregistry(string label) view returns (address)"]);
const LabelRegistered = parseAbiItem("event LabelRegistered(uint256 indexed tokenId, bytes32 indexed labelHash, string label, address owner, uint64 expiry, address indexed sender)");
const MARKET_KEYS = ["agent-context", "latest-forecast", "url", "agent-endpoint[web]"];
const PERSONA_KEYS = ["description", "volume-share", "stats", "agent-endpoint[web]"];

const sub = (registry, label) => client.readContract({ address: registry, abi: registryAbi, functionName: "getSubregistry", args: [label] });
async function labels(registry) {
  const logs = await client.getLogs({ address: registry, event: LabelRegistered, fromBlock: FROM_BLOCK, toBlock: "latest" });
  return [...new Set(logs.map((l) => l.args.label))];
}
async function texts(name, keys) {
  const r = await getRecords(client, { name, texts: keys });
  return { resolver: r.resolverAddress ?? null, t: Object.fromEntries(r.texts.map((x) => [x.key, x.value])) };
}
const json = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

export async function fleet() {
  try {
    const block = await client.getBlockNumber();
    const rootRegistry = await sub(ETH_REGISTRY, "morado");
    const markets = {};
    for (const m of await labels(rootRegistry)) {
      const name = `${m}.${ROOT}`;
      const rec = await texts(name, MARKET_KEYS);
      if (!rec.t["agent-context"]) continue; // not a market (for example the M0 test name)
      const registry = await sub(rootRegistry, m);
      const personaLabels = await labels(registry);
      const personas = await Promise.all(
        personaLabels.map(async (label) => {
          const pn = `${label}.${name}`;
          const p = await texts(pn, PERSONA_KEYS);
          if (!p.t.description) return null;
          const stats = json(p.t.stats) ?? {};
          return { label, name: pn, resolver: p.resolver, description: p.t.description, volumeShare: p.t["volume-share"], share: parseFloat(p.t["volume-share"]) / 100, stats, endpoint: p.t["agent-endpoint[web]"] };
        }),
      );
      markets[m] = {
        name,
        registry,
        resolver: rec.resolver,
        context: rec.t["agent-context"],
        latest: json(rec.t["latest-forecast"]),
        url: rec.t.url,
        personas: personas.filter(Boolean).sort((a, b) => b.share - a.share),
      };
    }
    return { ok: true, block: Number(block), rootRegistry, markets };
  } catch (e) {
    return { ok: false, error: String(e.shortMessage ?? e.message ?? e) };
  }
}

// One persona, resolved by name.
export async function persona(market, label) {
  try {
    const name = `${label}.${market}.${ROOT}`;
    const p = await texts(name, PERSONA_KEYS);
    if (!p.t.description) return { ok: true, found: false, name };
    return { ok: true, found: true, name, resolver: p.resolver, description: p.t.description, volumeShare: p.t["volume-share"], share: parseFloat(p.t["volume-share"]) / 100, stats: json(p.t.stats) ?? {}, endpoint: p.t["agent-endpoint[web]"] };
  } catch (e) {
    return { ok: false, error: String(e.shortMessage ?? e.message ?? e) };
  }
}
