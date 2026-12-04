// M0 check 5: create the public forecast topic (only this account's key may submit),
// submit one message, and read it back through the mirror node.
// Usage: HEDERA_AGENT_ACCOUNT_ID=0.0.x HEDERA_AGENT_PRIVATE_KEY=... node scripts/m0/hcs-topic.mjs [existingTopicId]
import { TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { clientFromEnv, mirrorUrl } from "../lib/hedera.mjs";

const { client, key, network } = clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY");
let topicId = process.argv[2];
if (!topicId) {
  const tx = await new TopicCreateTransaction()
    .setTopicMemo("Morado forecasts and scores")
    .setSubmitKey(key.publicKey)
    .execute(client);
  topicId = (await tx.getReceipt(client)).topicId.toString();
}
const body = JSON.stringify({ type: "m0-test", at: new Date().toISOString() });
const sub = await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(body).execute(client);
const receipt = await sub.getReceipt(client);
const seq = receipt.topicSequenceNumber.toString();

const url = `${mirrorUrl(network)}/api/v1/topics/${topicId}/messages/${seq}`;
let msg;
for (let i = 0; i < 20 && !msg; i++) {
  await new Promise((r) => setTimeout(r, 3000));
  const res = await fetch(url);
  if (res.ok) msg = await res.json();
}
if (!msg) throw new Error(`message ${seq} not visible on the mirror node yet`);
const readBack = Buffer.from(msg.message, "base64").toString("utf8");
console.log(JSON.stringify({ network, topicId, sequenceNumber: seq, consensusTimestamp: msg.consensus_timestamp, readBack, match: readBack === body }, null, 2));
client.close();
if (readBack !== body) process.exit(1);
