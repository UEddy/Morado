// Shared Hedera client setup. Keys come only from environment variables and are never printed.
import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";

export function parseKey(raw) {
  if (process.env.HEDERA_KEY_TYPE === "ED25519") return PrivateKey.fromStringED25519(raw);
  if (process.env.HEDERA_KEY_TYPE === "ECDSA") return PrivateKey.fromStringECDSA(raw);
  return PrivateKey.fromStringDer(raw);
}

export function clientFromEnv(idVar, keyVar) {
  const network = process.env.HEDERA_NETWORK ?? "testnet";
  const id = process.env[idVar];
  const rawKey = process.env[keyVar];
  if (!id || !rawKey) throw new Error(`${idVar} and ${keyVar} must be set`);
  const key = parseKey(rawKey);
  const client = network === "mainnet" ? Client.forMainnet() : Client.forTestnet();
  client.setOperator(AccountId.fromString(id), key);
  return { client, key, accountId: AccountId.fromString(id), network };
}

export function mirrorUrl(network) {
  return network === "mainnet" ? "https://mainnet.mirrornode.hedera.com" : "https://testnet.mirrornode.hedera.com";
}
