# For judges: two minutes, every claim checkable

Everything below starts at https://trymorado.vercel.app and needs no wallet. Each step says what to look at and how to check it somewhere Morado does not control.

## 1. See the forecast (0 to 15 s)

On the homepage the price line breaks into the crowd: every star is a persona, sized by its real share of volume and lit by its latest answer (Morado purple buys, grey sells, dim holds). Beyond the horizon line is the current forecast for the next 6 hours, with "Sealed on Hedera, message N".

- Switch ETH/USDC and HBAR/USDC above the sky.
- Tap or click a star: its ENS name appears; click again to open its page.

## 2. Verify it on Hedera (15 to 45 s)

Click "Sealed on Hedera, message N". HashScan opens the message on topic `0.0.11726504`. Check that its consensus time is before the window's `start`, which is in the message (Unix seconds).

- The forecast's `answers` field is a SHA-256 hash and `answersSeq` names the message holding every persona's answer, reason and market context. It is linked as "persona answers" on the [record page](https://trymorado.vercel.app/record).
- Raw JSON from the mirror node: https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11726504/messages
- After a window closes, its score message appears on the same topic: what actually happened, hit or miss, and the persistence and momentum baselines for the same window. The [record page](https://trymorado.vercel.app/record) joins them and shows the live tally beside the backtest. The backtest is labelled PARTIAL until the twin has answered every sampled test window.

## 3. Ask the twin (45 to 75 s)

https://trymorado.vercel.app/ask: pick a preset scenario or type one. Each group answers in plain words and the call appears beyond the horizon. Asks are labelled as scenarios, not forecasts: nothing there is sealed on Hedera. Free text runs on a small free model allowance; when it is used up, the page says the twin is resting and points to the presets.

## 4. See the agent's decisions (75 to 90 s)

Homepage, "What it powers", or https://trymorado.vercel.app/market/hbar. One decision per HBAR forecast (trade, hold or skip, with its reason), each with its own HCS message.

- Trades: open "trade" for the Hedera transaction; its memo is `morado forecast <seq>`.
- Profit and loss against simply holding is measured at the mainnet SaucerSwap price, because the testnet pool's price is far from the market. It is labelled on the page.
- The agent account: https://hashscan.io/testnet/account/0.0.11724667
- The agent runs on Hedera Agent Kit v4. A swap a guardrail policy blocks is recorded as a skip with the policy's reason.

## 5. See the fee hook (90 to 100 s)

Same section, or https://trymorado.vercel.app/market/eth. The fee every swap pays now, read from the hook on Sepolia, and each change with the forecast it followed and the volatility that actually came after.

- Contract: https://sepolia.etherscan.io/address/0x090544eF8afF7FA529b20CAF4760d6d7384c0080
- `cast call 0x090544eF8afF7FA529b20CAF4760d6d7384c0080 "fee()(uint24)" --rpc-url https://ethereum-sepolia-rpc.publicnode.com` returns the stored fee in hundredths of a bip (10000 = 1.00%).
- Code: [`contracts/src/MoradoFeeHook.sol`](contracts/src/MoradoFeeHook.sol), beforeSwap only.

## 6. Resolve the ENS names (100 to 120 s)

Homepage, "Every trader has a name", or https://trymorado.vercel.app/personas. The list is read from ENS on Sepolia, not from Morado's files. Each page shows the block it resolved at.

- Open any name in the ENS app, for example https://sepolia.app.ens.domains/dip-buyers.hbar.morado.eth, and compare the records.
- `eth.morado.eth` and `hbar.morado.eth` hold `latest-forecast`, which the forecaster key rewrites after each forecast. It is the only record that key may set: `node scripts/m6/ens-permissions.mjs` simulates writes from its address and shows every other record refused with `EACUnauthorizedAccountRoles`.
- Every name and record: `SITE_URL=https://trymorado.vercel.app node scripts/m4/verify-fleet.mjs`

## If something looks off

https://trymorado.vercel.app/status reads every source live: the latest forecast per market, scoring, the topic, the agent, the hook, the ENS records, the mainnet price and the backtest's progress. A source that does not answer is shown as not answering, never as old data.
