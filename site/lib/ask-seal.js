// Seals a free-text answer from Ask the twin on the Ask topic, from a Vercel function. Signs only with the Ask
// account (ASK_HEDERA_ACCOUNT_ID, ASK_HEDERA_PRIVATE_KEY), the topic's only submit key; no other Hedera key is
// on the server. Never throws: any problem returns { sealed: false, reason } and the answer is shown unsealed.
import { AccountId, Client, PrivateKey, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { ASK, FREE_PER_DAY, MIN_BALANCE_TINYBAR, askMessage, balanceTinybar, freeSealsSince, hashscanAsk, pacificDayStart } from "../../ledger/ask.mjs";

const TIMEOUT_MS = 12_000; // a healthy submit and receipt take a few seconds
let client = null;
let local = { day: 0, n: 0 }; // seals from this instance today, in case the mirror node lags

function getClient() {
  if (client) return client;
  const id = process.env.ASK_HEDERA_ACCOUNT_ID || ASK.account;
  const raw = process.env.ASK_HEDERA_PRIVATE_KEY;
  if (!ASK.topic || !id || !raw) return null;
  const c = ASK.network === "mainnet" ? Client.forMainnet() : Client.forTestnet();
  c.setOperator(AccountId.fromString(id), PrivateKey.fromStringDer(raw));
  c.setRequestTimeout(TIMEOUT_MS);
  client = c;
  return c;
}

export const askTopic = () => ASK.topic;

export async function sealFree(result) {
  let c;
  try {
    c = getClient();
  } catch {
    return { sealed: false, reason: "offline" };
  }
  if (!c) return { sealed: false, reason: "offline" };
  try {
    const day = pacificDayStart();
    if (local.day !== day) local = { day, n: 0 };
    const [count, balance] = await Promise.all([freeSealsSince(day), balanceTinybar(c.operatorAccountId.toString())]);
    if (Math.max(count, local.n) >= FREE_PER_DAY) return { sealed: false, reason: "cap" };
    if (balance < MIN_BALANCE_TINYBAR) return { sealed: false, reason: "balance" };
    local.n++;
    const text = askMessage({ kind: "free", ...result, question: result.scenario, at: Math.floor(Date.now() / 1000) });
    const seq = await Promise.race([
      (async () => {
        const tx = await new TopicMessageSubmitTransaction().setTopicId(ASK.topic).setMessage(text).execute(c);
        return (await tx.getReceipt(c)).topicSequenceNumber.toString();
      })(),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), TIMEOUT_MS)),
    ]);
    return { sealed: true, seq: Number(seq), topic: ASK.topic, url: hashscanAsk(seq) };
  } catch (e) {
    return { sealed: false, reason: e?.message === "timeout" ? "timeout" : "error" };
  }
}
