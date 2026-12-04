// Creates the Ask account (the given public key, funded from the agent account) and the Ask topic, whose only
// submit key is that account's key and which has no admin key, then writes ledger/ask-config.mjs.
// The Ask private key is never needed here. Usage:
//   HEDERA_AGENT_ACCOUNT_ID=... HEDERA_AGENT_PRIVATE_KEY=... node scripts/ask/setup.mjs <ask public key, DER>
import { writeFileSync } from "node:fs";
import { AccountCreateTransaction, Hbar, PublicKey, TopicCreateTransaction } from "@hiero-ledger/sdk";
import { clientFromEnv } from "../lib/hedera.mjs";
import { ASK } from "../../ledger/ask-config.mjs";

const FUND_HBAR = 10;
if (ASK.topic) throw new Error(`the Ask topic already exists: ${ASK.topic}`);
const pub = PublicKey.fromString(process.argv[2] ?? "");
const { client, network } = clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY");

const acct = await new AccountCreateTransaction().setKeyWithoutAlias(pub).setInitialBalance(new Hbar(FUND_HBAR)).setAccountMemo("Morado Ask the twin").execute(client);
const account = (await acct.getReceipt(client)).accountId.toString();
const topicTx = await new TopicCreateTransaction().setTopicMemo("Morado Ask the twin: public questions and the crowd's answers").setSubmitKey(pub).execute(client);
const topic = (await topicTx.getReceipt(client)).topicId.toString();
client.close();

writeFileSync(
  new URL("../../ledger/ask-config.mjs", import.meta.url),
  `// The Ask topic and its account, written once by scripts/ask/setup.mjs. Not secret: both are public on Hedera.\n// Until they exist, Ask the twin answers without sealing.\nexport const ASK = ${JSON.stringify({ network, topic, account })};\n`,
);
console.log(JSON.stringify({ network, account, topic, fundedHbar: FUND_HBAR, accountTx: acct.transactionId.toString(), topicTx: topicTx.transactionId.toString() }));
