# Finalist round: a 4-minute live demo

Everything runs live from https://trymorado.vercel.app. Open these tabs before going on: the homepage, /ask, /record, /market/hbar, /market/eth, /personas, and HashScan for topic 0.0.11734017.

## The demo

| Time | Screen | What I say |
|---|---|---|
| 0:00 | Homepage, first load | "Every trading agent reads this line, the same chart. None of them can ask who is on the other side of the trade." The line breaks into stars. |
| 0:20 | The sky, settled | "These are 51,082 real wallets from the Uniswap ETH/USDC pool, grouped by how they actually trade into 20 personas. Each star is a group, sized by its share of volume and lit by what it just said it will do." Hover a star to show its ENS name. |
| 0:45 | Beyond the horizon | "This is the twin's forecast for the next 6 hours, sealed on Hedera before the window opened." Click the seal; HashScan shows the consensus time before the window's start. |
| 1:10 | /ask | Pick "ETH falls 5% in the next hour", or type a scenario. "Each group answers in its own words, and weighted by real volume the answers become the call." Read out two of the answers on screen. |
| 1:50 | /record | "Every forecast is scored after its window against what the pool actually did, next to two simple baselines on the same window. The backtest covers 12 months, and the last 4 were never seen while building." Read the numbers as they are, including any loss. |
| 2:30 | /market/hbar, the agent | "A Hedera agent buys the HBAR forecast from Morado's paid feed over x402, checks it against Hedera, and acts on it within fixed limits. Every decision, including holds and any trade it skips because the fee is too large, is on the same topic with its payment, valued at mainnet prices." Open one trade on HashScan and show the memo. |
| 3:00 | /market/eth, the hook | "A Uniswap v4 hook sets the pool's fee from the volatility forecast, but only on calls the twin has proven on training data. Its high-volatility calls don't pass yet, so it holds. The 1% raise you see came before that gate existed. Each change names the forecast it followed." |
| 3:20 | /personas | "The whole crowd is an ENS subtree. This page is built from ENS, not from my files, and the forecaster key can change exactly one record." |
| 3:45 | Homepage | "A chart tells you what the market did. Morado asks the market's own traders what they will do next, and proves it said so first." |

## Prepared answers

**Why an LLM, not a statistical model?** The backtest runs the same personas with no model, acting on their historical averages, as a baseline. The record shows whether the model adds anything. A table of averages cannot answer a scenario it has not seen, such as a halt or a sudden listing; that is what Ask the twin is for.

**Isn't this overfit?** Thresholds and calibration use the first 8 months only. The last 4 months are test windows that were never used for building, and backtest personas come from the 60 days before the test period.

**How do I know you didn't edit a forecast?** Each one is a Hedera Consensus Service message with a network timestamp before its window. The persona answers are written first, and the forecast carries their hash. Scores are separate messages after the window. The topic is append-only.

**Why does the HBAR crowd look like one star?** Because it is: 18 automated wallets make 90.7% of that pool's volume. The site shows every crowd by volume and by wallet count so this is not hidden.

**Why testnet for the agent?** Zero cost and no real funds at risk. The forecasts come from mainnet data, and I value every trade at the mainnet price because the testnet pool's price is far from the market.

**Who can change the fee or the records?** The fee: one updater key, within bounds fixed at deploy, at most once an hour. ENS: the same key can set only `latest-forecast` on the two market names; everything else is refused, and `scripts/m6/ens-permissions.mjs` shows it.

**Why does your own agent pay for your own feed?** Because the feed is the product and the agent is a customer like any other: it proves the paid path works end to end every window, with the payment on the record. It pays Morado's service account, so the money stays in the project, and the sealed record stays free so anyone can check what the feed sells.

**What would you do next?** Run the twin on more pools, let any agent question a persona by its ENS name through an API, and move the hook's updater to a multisig before it prices real liquidity.
