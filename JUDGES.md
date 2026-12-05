# For judges: two minutes, every claim checkable

Everything below starts at https://trymorado.vercel.app and needs no wallet. Each step says what to look at and how to check it somewhere Morado does not control.

<!-- facts:start -->
[![Live from Hedera: forecasts sealed before their window, windows scored, persona accounts that signed their own answers, and HCS messages on Morado's topics](https://trymorado.vercel.app/api/facts)](https://trymorado.vercel.app/api/facts?format=json)

| Read from data | |
|---|---|
| Live record | The image above is drawn from the Hedera mirror node on each view ([JSON](https://trymorado.vercel.app/api/facts?format=json)): forecasts sealed before their window, windows scored, and every message on Morado's 3 HCS topics. HCS messages cannot be edited or deleted, and none of these topics has an admin key. |
| Signers | 32 persona accounts (20 ETH, 12 HBAR), each signing its own answer on topic 0.0.11734017, listed in [`data/persona-accounts.json`](data/persona-accounts.json) |
| Input hashes (SHA-256) | ETH swaps `58bc42f2013daedf95c1fe684beb774abcbeffa3958010932543a7a1ba9ebba6` (120 daily files); HBAR swaps `bb6a937f9ced00353f7c0652c9083eab492e1759584ac9e5b5c40d6bf845c559` (120 daily files); persona cards eth/personas.json `9e1010e1026c0000`, hbar/personas.json `6a8cd1ee28c9d9cc`, eth/persona-text.json `265edc517124f6c5`, hbar/persona-text.json `d06843b7786c20bd` (first 16 of 64 hex). Sealed in [message 1 on 0.0.11734017](https://hashscan.io/testnet/topic/0.0.11734017/message/1) at commit b38c839; `node scripts/verify-inputs.mjs` recomputes them |
<!-- facts:end -->

## 1. See the forecast (0 to 15 s)

On the homepage the price line breaks into the crowd: every star is a persona, sized by its real share of volume and lit by its latest answer (Morado purple buys, grey sells, dim holds). Beyond the horizon line is the current forecast for the next 6 hours, with "Sealed on Hedera, message N".

- Switch ETH/USDC and HBAR/USDC above the sky.
- Tap or click a star: its ENS name appears; click again to open its page.

## 2. Verify it on Hedera (15 to 45 s)

Click "Sealed on Hedera, message N". HashScan opens the message on topic `0.0.11734017` (forecasts before the Dec 5, 06:00 UTC window: `0.0.11726504`). Check that its consensus time is before the window's `start`, which is in the message (Unix seconds).

- The forecast's `answers` field is a SHA-256 hash and `answersSeq` names the message holding every persona's answer, reason and market context. It is linked as "persona answers" on the [record page](https://trymorado.vercel.app/record).
- Raw JSON from the mirror node: https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11734017/messages (and 0.0.11726504 for earlier forecasts)
- Before each forecast, each of the 32 personas submits its own answer, signed and paid for by its own Hedera account. The forecast's `answerSeqs` lists those messages; open any one and its payer is that persona's account, listed on [/personas](https://trymorado.vercel.app/personas).
- After a window closes, its score message appears on the same topic: what actually happened, hit or miss, and the persistence and momentum baselines for the same window. The [record page](https://trymorado.vercel.app/record) joins them and shows the live tally beside the backtest. The backtest covers 60 sampled test windows per market, with the baselines scored on the same windows.

## 3. Ask the twin (45 to 75 s)

https://trymorado.vercel.app/ask: pick a preset scenario or type one. Each group answers in plain words and the call appears beyond the horizon. Asks are labelled as scenarios, not forecasts. Free text runs on a small free model allowance; when it is used up, the page says the twin is resting and points to the presets.

- Every answer shows "Sealed on Hedera, message N": click it. HashScan opens the message on the Ask topic, `0.0.11733977`, a separate topic from the forecasts. It holds the question, every group's answer and reason, the model and whether it was a preset or free text. A long answer spans several chunks.
- On HashScan, the topic's submit key is the Ask account's key and it has no admin key: only that account can write, and nobody can edit or delete what it wrote.
- Raw JSON: https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11733977/messages

## 4. See the agent's decisions (75 to 90 s)

Homepage, "What it powers", or https://trymorado.vercel.app/market/hbar. One decision per HBAR forecast (trade, hold or skip, with its reason), each with its own HCS message.

- Trades: open "trade" for the Hedera transaction; its memo is `morado forecast <seq>`.
- Profit and loss against simply holding is measured at the mainnet SaucerSwap price, because the testnet pool's price is far from the market. It is labelled on the page.
- The agent account: https://hashscan.io/testnet/account/0.0.11724667
- Each window the agent buys the forecast it acts on from Morado's paid feed, https://trymorado.vercel.app/api/forecast/latest (0.05 HBAR over x402, Hedera testnet, x402.org facilitator), and checks it against HCS. The payment is linked on the decision ("x402 payment") and its transaction ID is in the decision's HCS message. Open the feed URL without paying and it answers 402 with the price. A kit policy caps the agent at 0.15 HBAR a window.
- The agent runs on Hedera Agent Kit v4. A swap a guardrail policy blocks is recorded as a skip with the policy's reason.

## 5. See the fee hook (90 to 100 s)

Same section, or https://trymorado.vercel.app/market/eth. The fee every swap pays now, read from the hook on Sepolia, and each change with the forecast it followed and the volatility that actually came after.

- Contract: https://sepolia.etherscan.io/address/0x090544eF8afF7FA529b20CAF4760d6d7384c0080
- `cast call 0x090544eF8afF7FA529b20CAF4760d6d7384c0080 "fee()(uint24)" --rpc-url https://ethereum-sepolia-rpc.publicnode.com` returns the stored fee in hundredths of a bip (10000 = 1.00%).
- Code: [`contracts/src/MoradoFeeHook.sol`](contracts/src/MoradoFeeHook.sol), beforeSwap only.
- The hook acts only on calls the twin has proven on training data: a volatility call below its training base rate leaves the fee unchanged. Its high-volatility calls do not pass today, so it holds on them. The 1.00% raise after ETH forecast 5 is labelled as made before the confidence gate existed (added 4 Dec, 77d4f88).

## 6. Resolve the ENS names (100 to 120 s)

Homepage, "Every trader has a name", or https://trymorado.vercel.app/personas. The list is read from ENS on Sepolia, not from Morado's files. Each page shows the block it resolved at.

- Open any name in the ENS app, for example https://sepolia.app.ens.domains/dip-buyers.hbar.morado.eth, and compare the records.
- `eth.morado.eth` and `hbar.morado.eth` hold `latest-forecast`, which the forecaster key rewrites after each forecast. It is the only record that key may set: `node scripts/m6/ens-permissions.mjs` simulates writes from its address and shows every other record refused with `EACUnauthorizedAccountRoles`.
- Every name and record: `SITE_URL=https://trymorado.vercel.app node scripts/m4/verify-fleet.mjs`

## 7. Verify the inputs (optional)

The twin's inputs are pinned on Hedera: one `inputs` message on the forecast topic ([message 1](https://hashscan.io/testnet/topic/0.0.11734017/message/1), commit `b38c839`) has the SHA-256 of the ETH and HBAR swap datasets, of each persona cards file, and the commit they came from. Recompute them:

```sh
git clone https://github.com/UEddy/Morado && cd Morado && git checkout <commit in the message>
node scripts/verify-inputs.mjs        # prints "match" for each hash, exits 1 on a mismatch
(cd data/eth/swaps && sha256sum *.csv.gz | sha256sum)    # the same ETH hash by hand
```

## If something looks off

https://trymorado.vercel.app/status reads every source live: the latest forecast per market, scoring, the topic, the agent, the Ask topic and its balance, the hook, the ENS records, the mainnet price and the backtest's progress. A source that does not answer is shown as not answering, never as old data.
