// End-to-end check of the Ask seal, run in GitHub Actions (Hedera gRPC). Makes a throwaway account and topic
// paid by the agent, seals one full-size answer through the site's own code (site/lib/ask-seal.js), reads it
// back from the mirror node, checks the daily count, then deletes the topic and the account (its HBAR returns
// to the agent). The throwaway key lives only in memory. Touches neither the forecast topic nor the Ask topic.
import { writeFileSync, readFileSync } from "node:fs";
import { AccountCreateTransaction, AccountDeleteTransaction, Hbar, PrivateKey, TopicCreateTransaction, TopicDeleteTransaction } from "@hiero-ledger/sdk";
import { clientFromEnv } from "../lib/hedera.mjs";

const CONFIG = new URL("../../ledger/ask-config.mjs", import.meta.url);
const original = readFileSync(CONFIG, "utf8");
const { client: agent, accountId: agentId } = clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY");
const key = PrivateKey.generateECDSA();
const account = (await (await new AccountCreateTransaction().setKeyWithoutAlias(key.publicKey).setInitialBalance(new Hbar(3)).setAccountMemo("Morado Ask selftest").execute(agent)).getReceipt(agent)).accountId;
const topic = (await (await new TopicCreateTransaction().setTopicMemo("Morado Ask selftest").setSubmitKey(key.publicKey).setAdminKey(agent.operatorPublicKey).execute(agent)).getReceipt(agent)).topicId;
console.log(`throwaway account ${account}, topic ${topic}`);
let ok = false;
try {
  writeFileSync(CONFIG, `export const ASK = ${JSON.stringify({ network: "testnet", topic: topic.toString(), account: account.toString() })};\n`);
  process.env.ASK_HEDERA_ACCOUNT_ID = account.toString();
  process.env.ASK_HEDERA_PRIVATE_KEY = key.toStringDer();
  // sealFree checks the cap and balance on the mirror node first, so wait until it knows the new account and topic.
  const M = "https://testnet.mirrornode.hedera.com/api/v1";
  for (let i = 0; i < 30; i++) {
    const [a, t] = await Promise.all([fetch(`${M}/accounts/${account}`), fetch(`${M}/topics/${topic}/messages?limit=1`)]);
    console.log(`mirror: account ${a.status}, topic ${t.status}`);
    if (a.ok && t.ok) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  const { sealFree } = await import("../../site/lib/ask-seal.js");
  const { readAsk, freeSealsSince, pacificDayStart } = await import("../../ledger/ask.mjs");
  const crowd = JSON.parse(readFileSync(new URL("../../site/app/crowd.json", import.meta.url), "utf8")).markets.eth.personas;
  const answers = crowd.map((p, i) => ({ id: p.id, action: ["buy", "sell", "hold"][i % 3], intensity: 0.55, reason: "x".repeat(200) }));
  const answer = { market: "eth", scenario: "Selftest: ETH drops 5% in an hour", asOf: 1, contextSeq: 1, model: "selftest", direction: "sell", band: "high", pressure: -0.1, strongShare: 0.3, answers };
  const t0 = Date.now();
  const seal = await sealFree(answer);
  console.log(`seal ${JSON.stringify(seal)} in ${Date.now() - t0} ms`);
  if (!seal.sealed) throw new Error("not sealed");
  let back = [];
  for (let i = 0; i < 20 && !back.length; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    back = await readAsk();
  }
  const m = back[0];
  const chunks = (await (await fetch(`https://testnet.mirrornode.hedera.com/api/v1/topics/${topic}/messages?limit=100`)).json()).messages.length;
  console.log(`read back message ${m?.seq}: ${chunks} chunks, ${m?.answers?.length} answers, kind ${m?.kind}, question "${m?.question}"`);
  if (m?.seq !== seal.seq || m.answers.length !== answers.length || m.kind !== "free" || m.question !== answer.scenario) throw new Error("read-back mismatch");
  const n = await freeSealsSince(pacificDayStart());
  console.log(`free seals counted today: ${n}`);
  if (n !== 1) throw new Error("daily count mismatch");
  ok = true;
} finally {
  writeFileSync(CONFIG, original);
  await (await new TopicDeleteTransaction().setTopicId(topic).execute(agent)).getReceipt(agent);
  const del = await new AccountDeleteTransaction().setAccountId(account).setTransferAccountId(agentId).freezeWith(agent).sign(key);
  await (await del.execute(agent)).getReceipt(agent);
  console.log(`deleted topic ${topic} and account ${account}; its HBAR went back to ${agentId}`);
  agent.close();
}
console.log(ok ? "SELFTEST PASSED" : "SELFTEST FAILED");
process.exit(ok ? 0 : 1);
