// The agent's decision rule (plan 5.4). Pure: the caller supplies the forecast, balances and today's trades.
export const LIMITS = {
  maxShare: 0.25, // up to 25% of the balance being spent
  maxTradesPerDay: 6,
  maxSlippage: 0.01, // 1% from the quote
};

// forecast: { seq, direction: "buy"|"sell"|"neutral", strong: boolean, band: "low"|"normal"|"high" }
// balances: { usdc, whbar } in token units; tradesToday: count of swaps since 00:00 UTC.
export function decide(forecast, balances, tradesToday, limits = LIMITS) {
  if (tradesToday >= limits.maxTradesPerDay) return { action: "hold", reason: `daily limit of ${limits.maxTradesPerDay} trades reached` };
  if (!forecast.strong || forecast.direction === "neutral") return { action: "hold", reason: "pressure not strong" };
  if (forecast.direction === "buy") {
    if (forecast.band === "high") return { action: "hold", reason: "strong buy pressure but volatility band is high" };
    if (!(balances.usdc > 0)) return { action: "hold", reason: "no USDC to spend" };
    return { action: "buy_whbar", spendUsdc: balances.usdc * limits.maxShare, memo: memo(forecast.seq) };
  }
  if (!(balances.whbar > 0)) return { action: "hold", reason: "no WHBAR to sell" };
  return { action: "sell_whbar", spendWhbar: balances.whbar * limits.maxShare, memo: memo(forecast.seq) };
}

export const memo = (seq) => `morado forecast ${seq}`;

export function minOut(quoted, limits = LIMITS) {
  return (BigInt(quoted) * BigInt(Math.round((1 - limits.maxSlippage) * 10000))) / 10000n;
}
