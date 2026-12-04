// M0 check 7 (read side): resolve test.morado.eth text records through the ENS Universal Resolver with ensjs.
// Usage: SEPOLIA_RPC_URL=... node scripts/m0/ens-resolve.mjs [name] [key...]
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { addEnsContracts } from "@ensdomains/ensjs";
import { getRecords } from "@ensdomains/ensjs/public";

const rpc = process.env.SEPOLIA_RPC_URL;
if (!rpc) throw new Error("SEPOLIA_RPC_URL is not set");
const [name = "test.morado.eth", ...keys] = process.argv.slice(2);
const texts = keys.length ? keys : ["description", "m0-delegated"];

const client = createPublicClient({ chain: addEnsContracts(sepolia), transport: http(rpc) });
const records = await getRecords(client, { name, texts });
console.log(JSON.stringify({ name, resolver: records.resolverAddress, texts: records.texts }, null, 2));
const missing = texts.filter((k) => !records.texts.some((t) => t.key === k && t.value));
if (missing.length) {
  console.error("missing records:", missing.join(", "));
  process.exit(1);
}
