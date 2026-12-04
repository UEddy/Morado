// Seals the current preset answers on the Ask topic, once per generation: a preset already sealed for the same
// generatedAt is skipped, so running this twice writes nothing new. Signs with the Ask account only.
// Usage: ASK_HEDERA_PRIVATE_KEY=... [ASK_HEDERA_ACCOUNT_ID=...] node scripts/ask/seal-presets.mjs
import { readFileSync } from "node:fs";
import { AccountId, Client, PrivateKey, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { ASK, askMessage, presetSeals, readAsk } from "../../ledger/ask.mjs";

export async function sealPresets(list, log = console.log) {
  if (!ASK.topic) throw new Error("no Ask topic yet: run scripts/ask/setup.mjs first");
  const raw = process.env.ASK_HEDERA_PRIVATE_KEY;
  if (!raw) throw new Error("ASK_HEDERA_PRIVATE_KEY must be set");
  if (!list.presets?.length || !list.generatedAt) throw new Error("no presets to seal");
  const done = presetSeals(await readAsk(), list.generatedAt);
  const client = ASK.network === "mainnet" ? Client.forMainnet() : Client.forTestnet();
  client.setOperator(AccountId.fromString(process.env.ASK_HEDERA_ACCOUNT_ID || ASK.account), PrivateKey.fromStringDer(raw));
  try {
    for (const p of list.presets) {
      if (done[p.id]) {
        log(`${p.id}: already sealed, message ${done[p.id].seq}`);
        continue;
      }
      const text = askMessage({ kind: "preset", preset: p.id, generatedAt: list.generatedAt, ...p, question: p.scenario, at: list.generatedAt, model: list.model, modelVersion: list.modelVersion });
      const tx = await new TopicMessageSubmitTransaction().setTopicId(ASK.topic).setMessage(text).execute(client);
      log(`${p.id}: sealed, message ${(await tx.getReceipt(client)).topicSequenceNumber.toString()}`);
    }
  } finally {
    client.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await sealPresets(JSON.parse(readFileSync(new URL("../../site/app/ask/presets.json", import.meta.url), "utf8")));
}
