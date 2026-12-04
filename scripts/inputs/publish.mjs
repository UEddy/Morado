// Posts one HCS message with the SHA-256 hashes of the swap datasets and the persona cards, and the commit they
// come from. Run by .github/workflows/inputs.yml on main (the agent key is not available anywhere else).
// Posts nothing if the record already has an inputs message with the same hashes. Add --dry-run to print it.
import { execSync } from "node:child_process";
import { TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { inputHashes } from "../../lib/input-hashes.mjs";
import { inputsMessage } from "../../ledger/messages.mjs";
import { currentTopic, readAll } from "../../ledger/topics.mjs";
import { clientFromEnv, mirrorUrl } from "../lib/hedera.mjs";

const root = new URL("../..", import.meta.url).pathname;
const dryRun = process.argv.includes("--dry-run");
const commit = process.env.GITHUB_SHA ?? execSync("git rev-parse HEAD", { cwd: root }).toString().trim();
const hashes = inputHashes(root);
const text = inputsMessage({ commit, repo: "UEddy/Morado", hashes });
console.log(text);
if (dryRun) process.exit(0);

const same = (m) => JSON.stringify([m.swaps, m.cards]) === JSON.stringify([hashes.swaps, hashes.cards]);
const posted = (await readAll(mirrorUrl("testnet"))).filter((m) => m.type === "inputs");
if (posted.some(same)) {
  const m = posted.find(same);
  console.log(`already on the record: message ${m.seq} on ${m.topic} (commit ${m.commit})`);
  process.exit(0);
}
const { client } = clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY");
try {
  const topic = currentTopic();
  const r = await (await new TopicMessageSubmitTransaction().setTopicId(topic).setMessage(text).execute(client)).getReceipt(client);
  console.log(`input hashes posted on ${topic} as sequence ${r.topicSequenceNumber}`);
} finally {
  client.close();
}
