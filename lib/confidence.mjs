// Confidence gating (plan addition, Dec 4). From training windows only, data/calibration.json holds, per market
// and per class the twin can call, how often that call was right and how often the class happened at all:
//   confidence = (hits + K * base) / (calls + K)   the twin's training hit rate for that call, shrunk toward the base rate
//   threshold  = base                              the training base rate of that class
// A forecast whose calibrated confidence is below the threshold adds nothing over the base rate: the agent holds
// (HBAR direction) and the hook leaves its fee unchanged (ETH volatility band).

// { value, threshold, low } for one part ("direction" or "band") of a forecast, or null without a table.
export function confidenceOf(cal, market, part, cls) {
  const c = cal?.confidence?.markets?.[market]?.[part]?.[cls];
  if (!c) return null;
  return { value: c.confidence, threshold: c.base, low: c.confidence < c.base };
}

// When the gate went live (commit 77d4f88 on main, Unix seconds). Fee changes before it were not gated.
export const GATE = { at: 1796422136, commit: "77d4f88", note: "before the confidence gate existed (added 4 Dec, 77d4f88)" };

export const fmtConf = (x) => x.toFixed(2);
export const lowConfidenceReason = (c) => `low confidence: ${fmtConf(c.value)} vs ${fmtConf(c.threshold)}`;
