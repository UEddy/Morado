// Hook fee per volatility band (plan 5.5), in hundredths of a bip as v4 expects (1_000_000 = 100%).
export const FEE_BY_BAND = { low: 500, normal: 3000, high: 10000 };
export const feeForBand = (band) => {
  if (!(band in FEE_BY_BAND)) throw new Error(`unknown band ${band}`);
  return FEE_BY_BAND[band];
};
