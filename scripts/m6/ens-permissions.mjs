// Shows the forecaster key's ENS permissions on Sepolia without sending anything: simulates setText from the
// forecaster's address on every kind of record. Only latest-forecast on the two market names may pass; every
// other record must revert with EACUnauthorizedAccountRoles (0x4b27a133).
// Usage: node scripts/m6/ens-permissions.mjs   (SEPOLIA_RPC_URL optional)
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";

const dep = JSON.parse(readFileSync(new URL("../../data/sepolia.json", import.meta.url), "utf8"));
const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com") });
const abi = parseAbi(["function setText(bytes name, string key, string value)"]);
const dns = (name) => `0x${Buffer.concat([...name.split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]).toString("hex")}`;
const forecaster = dep.hook.updater;
const cases = [
  [dep.ens.marketResolver, "eth.morado.eth", "latest-forecast", true],
  [dep.ens.marketResolver, "hbar.morado.eth", "latest-forecast", true],
  [dep.ens.marketResolver, "hbar.morado.eth", "url", false],
  [dep.ens.marketResolver, "hbar.morado.eth", "agent-context", false],
  [dep.ens.marketResolver, "eth.morado.eth", "avatar", false],
  [dep.ens.personaResolver, "automated-traders.hbar.morado.eth", "description", false],
  [dep.ens.personaResolver, "automated-traders.hbar.morado.eth", "latest-forecast", false],
];
const block = await client.getBlockNumber();
console.log(`forecaster ${forecaster}, Sepolia block ${block}`);
let bad = 0;
for (const [resolver, name, key, expect] of cases) {
  let ok = true, why = "";
  try {
    await client.simulateContract({ address: resolver, abi, functionName: "setText", args: [dns(name), key, "test"], account: forecaster, blockNumber: block });
  } catch (e) {
    ok = false;
    why = e.cause?.signature ?? e.shortMessage;
  }
  if (ok !== expect) bad++;
  console.log(`${ok ? "allowed " : "refused "} ${name} ${key}${why ? ` (${why === "0x4b27a133" ? "EACUnauthorizedAccountRoles" : why})` : ""}${ok === expect ? "" : "  UNEXPECTED"}`);
}
process.exit(bad ? 1 : 0);
