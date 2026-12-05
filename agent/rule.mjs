// The agent's decision rule (plan 5.4). Pure: the caller supplies the forecast, balances and today's trades.
// Confidence-weighted sizing, from the training calibration only (lib/confidence.mjs): a trade that passes the
// confidence gate is sized between a floor and the maxShare cap by how far its calibrated confidence exceeds the
// training base rate. SATURATION is the excess (in probability) at which the cap is reached.
export const SIZING = { floorShare: 0.1, saturation: 0.2 };

export const LIMITS = {
  maxShare: 0.25, // up to 25% of the balance being spent
  maxTradesPerDay: 6,
  maxSlippage: 0.01, // 1% from the quote
  maxFeeShare: 0.02, // skip a trade whose expected network fee is above 2% of its size (both at mainnet prices)
};

// { share, reason } for a call with calibrated confidence conf = { value, threshold }. Pure.
// share = floor + (cap - floor) * min(1, (value - threshold) / saturation); never above the cap, never below the floor.
export function sizeShare(conf, limits = LIMITS, sizing = SIZING) {
  if (!conf) return { share: limits.maxShare, reason: "no calibrated confidence for this call, full size" };
  const excess = Math.max(0, conf.value - conf.threshold);
  const t = Math.min(1, excess / sizing.saturation);
  const share = Math.min(limits.maxShare, Math.max(sizing.floorShare, sizing.floorShare + (limits.maxShare - sizing.floorShare) * t));
  return {
    share,
    reason: `size ${(share * 100).toFixed(1)}% of the balance (floor ${(sizing.floorShare * 100).toFixed(0)}%, cap ${(limits.maxShare * 100).toFixed(0)}%): confidence ${conf.value.toFixed(2)} is ${excess.toFixed(2)} above the ${conf.threshold.toFixed(2)} base rate`,
  };
}

// A trade that passes the rule is still skipped when its expected fee eats too much of it.
// tradeUsd and feeUsd are both valued at the mainnet price.
export function feeCheck(decision, { tradeUsd, feeUsd }, limits = LIMITS) {
  if (decision.action === "hold") return decision;
  const share = feeUsd / tradeUsd;
  if (!(share <= limits.maxFeeShare))
    return { action: "skip", reason: `expected fee $${feeUsd.toFixed(3)} is ${(share * 100).toFixed(1)}% of a $${tradeUsd.toFixed(2)} trade, above the ${(limits.maxFeeShare * 100).toFixed(0)}% limit`, skipped: decision.action, feeShare: share };
  return { ...decision, feeShare: share };
}

// forecast: { seq, direction: "buy"|"sell"|"neutral", strong: boolean, band: "low"|"normal"|"high" }
// balances: { usdc, whbar } in token units; tradesToday: count of swaps since 00:00 UTC.
// `share` (optional, from sizeShare) sets the fraction of the balance to spend; it can only lower the cap.
export function decide(forecast, balances, tradesToday, limits = LIMITS, sizing) {
  const share = Math.min(limits.maxShare, sizing?.share ?? limits.maxShare);
  const sizeReason = sizing?.reason;
  if (tradesToday >= limits.maxTradesPerDay) return { action: "hold", reason: `daily limit of ${limits.maxTradesPerDay} trades reached` };
  if (!forecast.strong || forecast.direction === "neutral") return { action: "hold", reason: "pressure not strong" };
  if (forecast.direction === "buy") {
    if (forecast.band === "high") return { action: "hold", reason: "strong buy pressure but volatility band is high" };
    if (!(balances.usdc > 0)) return { action: "hold", reason: "no USDC to spend" };
    return { action: "buy_whbar", spendUsdc: balances.usdc * share, memo: memo(forecast.seq), share, sizeReason };
  }
  if (!(balances.whbar > 0)) return { action: "hold", reason: "no WHBAR to sell" };
  return { action: "sell_whbar", spendWhbar: balances.whbar * share, memo: memo(forecast.seq), share, sizeReason };
}

export const memo = (seq) => `morado forecast ${seq}`;

// Rounded up, so the minimum is never below the slippage limit (the Agent Kit "Max slippage" policy checks it exactly).
export function minOut(quoted, limits = LIMITS) {
  return (BigInt(quoted) * BigInt(Math.round((1 - limits.maxSlippage) * 10000)) + 9999n) / 10000n;
}
