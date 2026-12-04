// The paid forecast feed (x402): public settings, no secrets. The feed is a Vercel route; the Hedera trading agent
// pays it in HBAR on Hedera testnet through the x402.org facilitator, once per window, before it decides.
export const X402 = {
  network: "hedera:testnet",
  asset: "0.0.0", // HBAR
  priceTinybar: "5000000", // 0.05 HBAR a call
  windowCapTinybar: "15000000", // the agent never spends more than 0.15 HBAR on the feed in one window (Agent Kit policy)
  payTo: "0.0.11733975", // the Ask account: public on HashScan, and the topic's seal payer
  facilitator: "https://x402.org/facilitator",
  feedUrl: "https://trymorado.vercel.app/api/forecast/latest",
};
export const hbar = (tinybar) => Number(tinybar) / 1e8;
