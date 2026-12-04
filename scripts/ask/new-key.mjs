// Local only. Makes the Ask account's key on your own machine: writes the private key to .env.ask (mode 600,
// never printed) and prints only the public key, which is what setup.mjs needs.
// Usage: node scripts/ask/new-key.mjs
import { existsSync, writeFileSync } from "node:fs";
import { PrivateKey } from "@hiero-ledger/sdk";

const FILE = new URL("../../.env.ask", import.meta.url).pathname;
if (existsSync(FILE)) throw new Error(".env.ask already exists; delete it only if that key was never used");
const key = PrivateKey.generateECDSA();
writeFileSync(FILE, `ASK_HEDERA_PRIVATE_KEY=${key.toStringDer()}\n`, { mode: 0o600 });
console.log(`public key: ${key.publicKey.toStringDer()}`);
