// Each persona's Hedera key, derived from one secret seed (the Actions secret PERSONA_SEED, 32 random bytes as
// hex): HMAC-SHA256(seed, "morado persona <market> <label> <i>"), the first i that gives a valid secp256k1
// key. The seed is never printed or stored in the repository; the derived keys exist only in memory.
import { createHmac } from "node:crypto";
import { PrivateKey } from "@hiero-ledger/sdk";
import { personaText } from "./persona-text.mjs";

// Persona id to its ENS label (for example p01 to automated-traders), from the reviewed persona text.
export function personaLabels(market) {
  return Object.fromEntries(Object.entries(personaText(market)).map(([id, t]) => [id, t.label]));
}

const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n; // secp256k1 order

export function personaKey(seedHex, market, label) {
  if (!/^[0-9a-fA-F]{64}$/.test(seedHex ?? "")) throw new Error("PERSONA_SEED must be 32 bytes as 64 hex characters");
  const seed = Buffer.from(seedHex, "hex");
  for (let i = 0; i < 100; i++) {
    const d = createHmac("sha256", seed).update(`morado persona ${market} ${label} ${i}`).digest();
    const n = BigInt(`0x${d.toString("hex")}`);
    if (n > 0n && n < N) return PrivateKey.fromBytesECDSA(d);
  }
  throw new Error("no valid key");
}
