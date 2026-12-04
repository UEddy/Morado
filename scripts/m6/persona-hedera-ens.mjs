// Prints the owner-signed commands that add each persona's Hedera testnet account as the ENS text record
// "hedera-account" on <label>.<market>.morado.eth. The forecaster key cannot write records on the persona resolver
// (see ens-permissions.mjs), so these need the morado.eth owner key, which stays in Eddy's local Foundry keystore.
// Usage (Local): OWNER_ACCOUNT=<keystore name> node scripts/m6/persona-hedera-ens.mjs > /tmp/persona-ens.sh, read it, then bash it.
import { readFileSync } from "node:fs";

const dep = JSON.parse(readFileSync(new URL("../../data/sepolia.json", import.meta.url), "utf8"));
const { accounts } = JSON.parse(readFileSync(new URL("../../data/persona-accounts.json", import.meta.url), "utf8"));
const dns = (name) => `0x${Buffer.concat([...name.split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]).toString("hex")}`;
const rows = Object.entries(accounts).flatMap(([m, byLabel]) => Object.entries(byLabel).map(([label, id]) => [`${label}.${m}.morado.eth`, id]));
if (!rows.length) throw new Error("data/persona-accounts.json lists no accounts yet");
console.log("set -e");
console.log(': "${OWNER_ACCOUNT:?set OWNER_ACCOUNT to your Foundry keystore account name}"');
console.log(': "${SEPOLIA_RPC_URL:=https://ethereum-sepolia-rpc.publicnode.com}"');
for (const [name, id] of rows) {
  if (!/^0\.0\.\d+$/.test(id)) throw new Error(`bad account ${id}`);
  console.log(`cast send ${dep.ens.personaResolver} 'setText(bytes,string,string)' ${dns(name)} hedera-account ${id} --account "$OWNER_ACCOUNT" --rpc-url "$SEPOLIA_RPC_URL"  # ${name}`);
}
