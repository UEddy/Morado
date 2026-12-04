// Gives each of the 32 personas its own Hedera testnet account, and creates the forecast topic the personas can
// sign on. Run in GitHub Actions (ask Eddy first): needs HEDERA_AGENT_ACCOUNT_ID, HEDERA_AGENT_PRIVATE_KEY and
// PERSONA_SEED. Keys derive from the seed (lib/persona-keys.mjs) and exist only in memory; nothing secret is printed.
//   1. For each persona: reuse its account if the mirror node already knows its key, else create it, funded with
//      FUND_HBAR from the agent, memo "Morado persona <label>.<market>.morado.eth".
//   2. Unless ledger/topics.mjs already has one: a new topic whose submit key is 1 of [agent, 32 personas], with no
//      admin key, auto-renewed by the agent.
// Prints the accounts and the topic as JSON; they are committed to data/persona-accounts.json and ledger/topics.mjs.
import { readFileSync } from "node:fs";
import { AccountCreateTransaction, Hbar, KeyList, TopicCreateTransaction } from "@hiero-ledger/sdk";
import { clientFromEnv, mirrorUrl } from "../lib/hedera.mjs";
import { personaKey, personaLabels } from "../../lib/persona-keys.mjs";
import { TOPICS } from "../../ledger/topics.mjs";

const FUND_HBAR = 2; // about 4 answers a day at roughly 0.002 HBAR each: well over a year
const root = new URL("../..", import.meta.url).pathname;
const seed = process.env.PERSONA_SEED;
const { client, accountId: agentId, key: agentKey, network } = clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY");
const mirror = mirrorUrl(network);
const out = { network, accounts: {}, created: 0, reused: 0 };
const pubs = [];
try {
  for (const market of ["eth", "hbar"]) {
    out.accounts[market] = {};
    const labels = personaLabels(market);
    for (const { id: pid } of JSON.parse(readFileSync(`${root}data/${market}/personas.json`, "utf8")).personas) {
      const p = { id: pid, label: labels[pid] };
      if (!p.label) throw new Error(`no label for ${market} ${pid}`);
      const pub = personaKey(seed, market, p.label).publicKey;
      pubs.push(pub);
      const known = await (await fetch(`${mirror}/api/v1/accounts?account.publickey=${pub.toStringRaw()}&limit=1`)).json();
      let id = known.accounts?.[0]?.account;
      if (id) out.reused++;
      else {
        const tx = await new AccountCreateTransaction().setKeyWithoutAlias(pub).setInitialBalance(new Hbar(FUND_HBAR)).setAccountMemo(`Morado persona ${p.label}.${market}.morado.eth`).execute(client);
        id = (await tx.getReceipt(client)).accountId.toString();
        out.created++;
      }
      out.accounts[market][p.label] = id;
      console.log(`${p.label}.${market}.morado.eth ${id}`);
    }
  }
  if (TOPICS.some((t) => t.personas)) out.topic = TOPICS.find((t) => t.personas).id;
  else {
    const submitKey = new KeyList([agentKey.publicKey, ...pubs], 1);
    const tx = await new TopicCreateTransaction()
      .setTopicMemo("Morado forecasts and scores: the agent and each of the 32 personas sign their own messages")
      .setSubmitKey(submitKey)
      .setAutoRenewAccountId(agentId)
      .execute(client);
    out.topic = (await tx.getReceipt(client)).topicId.toString();
    out.topicTx = tx.transactionId.toString();
  }
} finally {
  client.close();
}
console.log(JSON.stringify(out));
