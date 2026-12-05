// The agent's book at mainnet prices (plan 5.4). Trades execute on Hedera testnet, whose SaucerSwap pool
// prices HBAR far from the market, so each trade is re-priced: it is filled at the mainnet SaucerSwap V2
// WHBAR/USDC 0.15% price recorded in its HCS "agent" message, less that pool's 0.15% fee, and every network
// fee is charged in HBAR. PnL is the book's value against simply holding the starting balances, both at the
// same mainnet price. A deposit recorded on a decision (test USDC sent to the agent) is added to both the book
// and the holding baseline, so funding is never counted as profit; each x402 feed payment is a cost in HBAR.
// Pure; the site and the README read it from the HCS record.
export const MAINNET_POOL_FEE = 0.0015;

// messages: the record's "agent" messages in order. priceNow: USD per HBAR on mainnet now.
export function agentBook(messages, priceNow) {
  const agent = messages.filter((m) => m.type === "agent");
  if (!agent.length) return null;
  const start = { ...agent[0].balances };
  const book = { ...start };
  let feesUsd = 0, traded = 0, skipped = 0, held = 0;
  let feedHbar = 0;
  for (const m of agent) {
    if (m.deposit?.usdc > 0) (book.usdc += m.deposit.usdc), (start.usdc += m.deposit.usdc);
    if (m.x402?.tx && m.x402.hbar > 0) (book.hbar -= m.x402.hbar), (feedHbar += m.x402.hbar), (feesUsd += m.x402.hbar * m.priceUsd);
    if (m.action === "skip") skipped++;
    else if (m.action === "hold") held++;
    else {
      traded++;
      const net = m.amountIn * (1 - MAINNET_POOL_FEE);
      if (m.action === "buy_whbar") (book.usdc -= m.amountIn), (book.hbar += net / m.priceUsd);
      else if (m.action === "sell_whbar") (book.hbar -= m.amountIn), (book.usdc += net * m.priceUsd);
      book.hbar -= m.feeHbar ?? 0;
      feesUsd += m.feeUsd ?? 0;
    }
  }
  const value = (b) => b.usdc + b.hbar * priceNow;
  return {
    decisions: agent.length,
    traded,
    held,
    skipped,
    start,
    book: { hbar: Number(book.hbar.toFixed(8)), usdc: Number(book.usdc.toFixed(6)) },
    priceNow,
    valueUsd: value(book),
    holdValueUsd: value(start),
    pnlUsd: value(book) - value(start),
    feesUsd,
    feedHbar: Number(feedHbar.toFixed(8)),
  };
}
