# Submission text (ETHGlobal Agentic Markets)

Paste each block into the matching field. Numbers marked BACKTEST are updated from docs/RESULTS.md once the sampled test windows are answered (backtest.yml, daily); read the live tally from https://trymorado.vercel.app/record on the day.

## Project name

Morado

## Short description (one line)

Morado clones a market's crowd from 52,533 real wallets, asks it what happens next, and seals the answer on Hedera before the market moves.

## Description

**Before.** Trading bots all read the same chart, yet the crowd still catches them flat-footed. On SaucerSwap, 18 bots make up 91% of HBAR volume, and no chart reveals what they'll do next.

**The shift.** Morado clones the crowd from 52,533 real wallets, asks it what happens next, and seals the answer on Hedera before the market moves.

**After.** The agent trades or refuses with a reason, the pool changes its fee only on calls the twin has proven on training data, and the public record is scored against baselines.

How it works: Morado turns real swap history into a crowd of trader agents. It pulled 606,155 swaps by 52,533 wallets from two mainnet pools (Uniswap v3 ETH/USDC on Ethereum and SaucerSwap V2 WHBAR/USDC on Hedera) and grouped the wallets by how they actually trade into 32 personas, such as dip accumulators, rally sellers, trend followers, occasional traders and, in HBAR, 18 automated wallets that make 90.7% of the volume. Every 6 hours each persona sees the latest market and answers buy, sell or hold, how hard and why. Weighted by real volume, the answers become a forecast for the next 6 hours: net pressure and a volatility band.

Each forecast is committed to a Hedera Consensus Service topic before its window opens, with the hash of every persona answer behind it, then scored after the window against what the pool actually did, beside persistence and momentum baselines on the same window. Nobody, including me, can edit the record. A 12-month backtest against three baselines (including the same personas with no model) is published whatever it shows.

The forecast drives three live uses. A Hedera agent buys each forecast from Morado's paid feed over x402, trades HBAR and USDC on SaucerSwap within fixed limits, skips trades whose fee would eat them, and records every decision on HCS. A Uniswap v4 hook sets its pool's swap fee from the volatility forecast, only on calls the twin has proven on its training windows; its high-volatility calls do not pass yet, so on those it holds. And every persona is an ENS name under morado.eth, so anyone, human or agent, can find and question the market's traders by name; the site itself discovers the crowd from ENS.

Anyone can ask the twin a scenario in plain words at https://trymorado.vercel.app/ask, with no wallet.

## How it's made

- **Data:** swaps from The Graph's Uniswap v3 subgraph and the Hedera mirror node (SaucerSwap V2 contract logs), stored as files and 5-minute bars.
- **Personas:** wallet features over 60 days (trade count, median size, buy share after a 1-hour drop of 1% or more, sell share after a rise, reaction time, active hours), k-means with a fixed seed, and k chosen per market by one elbow rule capped at one persona per 10 active wallets (20 for ETH, 12 for HBAR).
- **Twin:** both markets in one batched gemini-3.6-flash call every 6 hours with a JSON schema; volume-weighted aggregation; thresholds calibrated on training windows only. Free tier, capped at 18 calls a day per model and tracked in the repo.
- **Ledger:** answers, forecasts, scores and agent decisions as JSON messages on HCS topic 0.0.11734017 (earlier ones on 0.0.11726504; Hiero SDK), each persona answer signed by that persona's own Hedera account (32 accounts), read back only from the mirror node. GitHub Actions runs every 6 hours.
- **Agent:** Hedera Agent Kit v4 with a custom SaucerSwap V2 swap plugin on Hedera testnet; its limits are kit policies. Gas comes from the mirror node's estimate plus 20%, a fee rule skips trades whose fee is above 2% of their size, and memos name the forecast. Trades are valued at the mainnet SaucerSwap price read from `slot0` through the mainnet mirror node.
- **Hook:** Solidity 0.8.26 and Foundry; a beforeSwap-only v4 hook with the dynamic-fee override, deployed through CREATE2 with HookMiner on Sepolia, on a pool I seeded.
- **ENS:** ENSv2 on Sepolia: a UserRegistry per market, separate PermissionedResolvers for markets and personas, and `grantSetterRoles` giving the forecaster one text key. The site enumerates labels from the registries' `LabelRegistered` events and resolves records with ensjs through the Universal Resolver.
- **Paid feed:** `/api/forecast/latest` on Vercel behind x402 (`@x402/next`, `@x402/hedera`), 0.05 HBAR a call on Hedera testnet through the x402.org facilitator; the agent pays it with `@x402/fetch` as an Agent Kit tool.
- **Site:** Next.js 16 on Vercel, server-rendered from live sources (the mirror node, Sepolia, the mainnet price), with a canvas night sky in which every star is a persona, and light and dark themes.

Something hacky: the testnet SaucerSwap pool prices HBAR near $2.19, so the agent's results would be meaningless at its own fills. Every decision records the mainnet price at the block it was made, and the book is re-priced at mainnet.

## Links

- Live demo: https://trymorado.vercel.app
- Repository: https://github.com/UEddy/Morado
- For judges: https://github.com/UEddy/Morado/blob/main/JUDGES.md
- HCS topic: https://hashscan.io/testnet/topic/0.0.11734017 (from the Dec 5, 06:00 UTC window; earlier forecasts https://hashscan.io/testnet/topic/0.0.11726504)
- Ask the twin topic: https://hashscan.io/testnet/topic/0.0.11733977
- Hook: https://sepolia.etherscan.io/address/0x090544eF8afF7FA529b20CAF4760d6d7384c0080
- ENS: https://sepolia.app.ens.domains/morado.eth

## Hedera: Smartest DeFi Agent

The Morado agent decides and executes a DeFi action on Hedera from a forecast it did not write itself: a crowd of 12 HBAR trader personas built from real SaucerSwap mainnet wallets, committed on HCS before the window opens. Each window it first buys that forecast from Morado's paid feed (0.05 HBAR over x402 on Hedera testnet, x402.org facilitator) and checks it against the sealed HCS message. A call whose calibrated confidence, from training windows only, is below the training base rate is a hold. Its rule is in `agent/rule.mjs`. On a strong buy call with volatility not high it buys WHBAR with its USDC; on a strong sell call it sells WHBAR; otherwise it holds. The trade is sized from 10% to 25% of the balance by how far confidence clears the base rate. It makes at most 6 trades a day with 1% maximum slippage, and it skips any trade whose expected network fee (gas estimate plus 20%, plus the token allowance) is above 2% of the trade, at mainnet prices. It runs on Hedera Agent Kit v4: the limits and a 0.15 HBAR per-window cap on the feed are kit policies, and the swap is a custom kit plugin. Every swap's memo names the HCS forecast it followed, and every decision, including holds and skips with their reasons and the feed payment's transaction ID, is its own HCS message, so the full audit trail lives on Hedera. It trades on SaucerSwap testnet and is valued at mainnet prices. README section "The agent trades on it" explains the decision-making.

## Uniswap Foundation

MoradoFeeHook (`contracts/src/MoradoFeeHook.sol`) is a beforeSwap-only Uniswap v4 hook on a dynamic-fee pool. It returns the stored fee with the override flag (line 67). `setFee` (line 55) can be called only by the updater, within bounds fixed at deploy (0.05% to 1.00%), at most once an hour, and emits the HCS sequence number of the forecast it followed. The fee follows the ETH twin's volatility forecast (0.05% low, 0.30% normal, 1.00% high), but only on calls whose calibrated confidence, from training windows only, is at or above the training base rate; otherwise the fee is left unchanged. The twin's high-volatility calls do not pass today (right on 1 of 9 training windows, 17% against 33%), so on those the hook holds. Its one fee raise, to 1.00% after ETH forecast 5, was made before the confidence gate existed (added 4 Dec, 77d4f88). The ETH twin itself is built from Uniswap v3 ETH/USDC swap data. Foundry tests cover the updater, bounds, rate limit, exact fee charged and permissions. Deployed on Sepolia at 0x090544eF8afF7FA529b20CAF4760d6d7384c0080. Feedback: FEEDBACK.md.

## ENS: Best Integration of AI Agents with ENSv2

Morado's crowd of trader agents is published as an ENSv2 subtree on Sepolia: morado.eth, eth.morado.eth and hbar.morado.eth, and 32 persona names such as dip-buyers.hbar.morado.eth. Each persona's records hold its description, its volume share, its statistics as JSON and `agent-endpoint[web]`, where it can be questioned. Each market's `latest-forecast` record points to the newest forecast on Hedera. Nothing is hard-coded: the site discovers every market and persona from ENS alone, starting at ENSv2's .eth registry and reading each subregistry's `LabelRegistered` events, then resolves every record through the Universal Resolver with ensjs (`site/lib/ens.js`). Markets and personas use separate PermissionedResolvers, so a `grantSetterRoles` grant lets the forecaster key set `latest-forecast` on the market names and nothing else; `scripts/m6/ens-permissions.mjs` shows every other write refused with EACUnauthorizedAccountRoles. ENS turns an opaque model into a fleet of named, discoverable agents that any human or agent can look up.

## AI usage disclosure

Gemini (gemini-3.6-flash and gemini-3.8-flash) is part of the product: it answers for the personas and wrote each persona's description once. I built Morado with Claude Code as a coding assistant; the plan, the decisions and every key are mine.
