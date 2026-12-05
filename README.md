# Morado

**Before.** Trading bots all read the same chart, yet the crowd still catches them flat-footed. On SaucerSwap, 18 bots make up 91% of HBAR volume, and no chart reveals what they'll do next.

**The shift.** Morado clones the crowd from 52,533 real wallets, asks it what happens next, and seals the answer on Hedera before the market moves.

**After.** The agent trades or refuses with a reason, the pool changes its fee only on calls the twin has proven on training data, and the public record is scored against baselines.

![The ETH/USDC crowd: 51,082 wallets in 20 personas, each a star sized by its share of volume, with the sealed forecast beyond the horizon](brand/submission/screenshot-1-hero.png)

- **Live site:** https://trymorado.vercel.app
- **Ask the twin** (no wallet, no signup): https://trymorado.vercel.app/ask. Every question and the crowd's answer are sealed on their own Hedera topic.
- **The live track record**, read from Hedera as the page loads: https://trymorado.vercel.app/record
- **The forecast record itself:** Hedera testnet topic [`0.0.11734017`](https://hashscan.io/testnet/topic/0.0.11734017), where each of the 32 personas signs its own answer from its own Hedera account before the forecast; forecasts before the Dec 5, 06:00 UTC window are on [`0.0.11726504`](https://hashscan.io/testnet/topic/0.0.11726504)
- **For judges:** [JUDGES.md](JUDGES.md), a two-minute path with every claim checkable

<!-- facts:start -->
[![Live from Hedera: forecasts sealed before their window, windows scored, persona accounts that signed their own answers, and HCS messages on Morado's topics](https://trymorado.vercel.app/api/facts)](https://trymorado.vercel.app/api/facts?format=json)

| Read from data | |
|---|---|
| Live record | The image above is drawn from the Hedera mirror node on each view ([JSON](https://trymorado.vercel.app/api/facts?format=json)): forecasts sealed before their window, windows scored, and every message on Morado's 3 HCS topics. HCS messages cannot be edited or deleted, and none of these topics has an admin key. |
| Signers | 32 persona accounts (20 ETH, 12 HBAR), each signing its own answer on topic 0.0.11734017, listed in [`data/persona-accounts.json`](data/persona-accounts.json) |
| Input hashes (SHA-256) | ETH swaps `58bc42f2013daedf95c1fe684beb774abcbeffa3958010932543a7a1ba9ebba6` (120 daily files); HBAR swaps `bb6a937f9ced00353f7c0652c9083eab492e1759584ac9e5b5c40d6bf845c559` (120 daily files); persona cards eth/personas.json `9e1010e1026c0000`, hbar/personas.json `6a8cd1ee28c9d9cc`, eth/persona-text.json `265edc517124f6c5`, hbar/persona-text.json `d06843b7786c20bd` (first 16 of 64 hex). Sealed in [message 1 on 0.0.11734017](https://hashscan.io/testnet/topic/0.0.11734017/message/1) at commit b38c839; `node scripts/verify-inputs.mjs` recomputes them |
<!-- facts:end -->

I built Morado solo for ETHGlobal Agentic Markets.

## How it works

1. **Read the crowd.** I pull real swaps from two mainnet pools: Uniswap v3 ETH/USDC 0.05% on Ethereum (The Graph) and SaucerSwap V2 WHBAR/USDC 0.15% on Hedera (mirror node). That is 606,155 swaps by 52,533 wallets over 60 days.
2. **Build the twin.** I group the wallets by how they actually trade, with k-means on their real behaviour (how often, how big, what they did after a 1% move, how fast). k is chosen from the data by one rule for both markets: 20 personas for ETH, 12 for HBAR. Each persona keeps its real statistics.
3. **Ask the twin.** Every 6 hours each persona sees the latest market and answers buy, sell or hold, how hard, and why. Weighted by each group's real share of volume, the answers become a forecast for the next 6 hours: net pressure and a volatility band.
4. **Commit before the outcome.** The persona answers, then the forecast with their hash, go to a Hedera Consensus Service topic before the window opens. After it closes, Morado scores the forecast against what the pool actually did, beside two simple baselines on the same window, and writes the score to the same topic. Nobody, me included, can edit the record.

One finding I did not expect: in the HBAR pool, 18 automated wallets make 90.7% of the volume. The twin weights by volume, so in HBAR it mostly asks what the bots will do. The site shows every crowd by volume and by wallet count side by side so this is plain to see.

## Three uses, all live

### The agent trades on it (Hedera)

How Morado decides, in [`agent/rule.mjs`](agent/rule.mjs) and [`agent/run.mjs`](agent/run.mjs), in order:

1. **It buys its forecast.** Each window it pays 0.05 HBAR over x402 for the forecast it is about to act on, from Morado's paid feed, and uses it only if it matches the message sealed on HCS (see [Who would pay, and how](#who-would-pay-and-how)).
2. **Confidence gate.** Each forecast carries a calibrated confidence from training windows only. Below the training base rate the agent holds and says so on HCS ("low confidence: <value> vs <threshold>"); the hook keeps its fee in the same case ([`lib/confidence.mjs`](lib/confidence.mjs)).
3. **The rule.** On a **strong buy** call with volatility not high, it buys WHBAR with its USDC. On a **strong sell** call it sells WHBAR. Otherwise it **holds**.
4. **Sizing.** The trade is 10% to 25% of the balance, by how far confidence clears the base rate, and the HCS message says why ("size 13.4% of the balance ... confidence 0.41 is 0.05 above the 0.36 base rate").
5. **Limits.** At most 6 trades a day and 1% slippage from the SaucerSwap quote. It **skips** a trade whose expected network fee is above 2% of its size, both at mainnet prices; gas is the mirror node's estimate plus 20%.
6. **On the record.** Every swap's memo is `morado forecast <HCS sequence>`. Every decision, including holds and skips with their reasons, is written to the HCS topic with the forecast it followed and the feed payment's transaction ID.

It runs on Hedera Agent Kit v4: the limits and the feed's spend cap (0.15 HBAR a window) are kit policies checked before any transaction is built, its HCS messages go out through the core consensus plugin, and the SaucerSwap V2 swap is a custom kit plugin ([`agent/kit.mjs`](agent/kit.mjs)).

One skip on the record is a bug, labelled as such on the site: HBAR forecast 25 ([HCS 28 on 0.0.11726504](https://hashscan.io/testnet/topic/0.0.11726504/message/28)) was refused by the agent's own slippage policy because the swap's minimum output was rounded down to just under the 1% limit. Fixed Dec 5 in 5ba7ebb; the next attempt passed that policy.

It runs on Hedera testnet, so no real funds are at risk. The testnet SaucerSwap pool prices HBAR far from the market (it filled near $2.19 per HBAR), so I value every trade and the profit and loss at the **mainnet** SaucerSwap V2 WHBAR/USDC price. Everywhere it says: executed on testnet, measured at mainnet prices. Its first trade bought $2.87 of HBAR at $0.0483 and paid $0.126 in fees, 4.4% of the trade. That is why the fee rule exists: under it, that trade would have been skipped. The site shows the live book against simply holding.

### A pool prices itself with it (Uniswap v4)

[`MoradoFeeHook`](contracts/src/MoradoFeeHook.sol) sets a dynamic-fee pool's swap fee from the ETH twin's volatility band (0.05% low, 0.30% normal, 1.00% high), but only on calls the twin has proven on its training windows: a call whose calibrated confidence is below its training base rate leaves the fee unchanged. Today the twin's high-volatility calls do not pass (right on 1 of 9 training windows, 17% against a 33% base rate), so on those the hook holds. It does not claim to raise fees ahead of volatility yet; it changes the fee only where the training record supports the call.

- beforeSwap is the only permission ([line 48](contracts/src/MoradoFeeHook.sol#L48)); it returns the stored fee with the override flag ([line 67](contracts/src/MoradoFeeHook.sol#L67)).
- `setFee` ([line 55](contracts/src/MoradoFeeHook.sol#L55)): only the updater, within bounds fixed at deploy, at most once an hour, and it emits the HCS sequence number of the forecast it followed.
- Tests in [`contracts/test/MoradoFeeHook.t.sol`](contracts/test/MoradoFeeHook.t.sol): only the updater can set; bounds hold; the rate limit holds; swaps pay exactly the stored fee; no other permission is set.
- Fuzz and invariant tests in [`contracts/test/MoradoFeeHook.invariant.t.sol`](contracts/test/MoradoFeeHook.invariant.t.sol), on the hook built with its Sepolia constructor arguments (forecaster `0x3E72...ed52`, bounds 500 to 10000): the fee is always within 500 to 10000, updates are at least an hour apart, and only the forecaster can update, over 256 runs of 500 random calls each.
- Deployed on Sepolia at [`0x090544eF8afF7FA529b20CAF4760d6d7384c0080`](https://sepolia.etherscan.io/address/0x090544eF8afF7FA529b20CAF4760d6d7384c0080) on a pool I seeded, with its source [verified on Sourcify](https://repo.sourcify.dev/11155111/0x090544eF8afF7FA529b20CAF4760d6d7384c0080) (exact match). Its first change set the fee to 1.00% after ETH forecast 5 (high volatility), before the confidence gate existed (added 4 Dec, 77d4f88). Its second update, after ETH forecast 12 (also high volatility, [tx](https://sepolia.etherscan.io/tx/0x7edceb32761b61f4b005abed235d18c4dbbf963f4da18c4f1b12a13a3872d9c5)), kept the fee at 1.00%, also before the gate existed. Both windows were scored high volatility. Feedback for Uniswap: [FEEDBACK.md](FEEDBACK.md).

### Every persona has a name (ENS)

The crowd is an agent fleet published as an ENSv2 subtree on Sepolia: `morado.eth`, a name per market (`eth.morado.eth`, `hbar.morado.eth`) and a name per persona, such as `dip-buyers.hbar.morado.eth`. Each persona's records hold its description, volume share, its statistics as JSON, and `agent-endpoint[web]`, a page where it can be questioned. Each market's `latest-forecast` record points to the newest forecast on HCS.

- **No hard-coded crowd.** The site finds the personas from ENS alone ([`site/lib/ens.js`](site/lib/ens.js)). It starts at ENSv2's own `.eth` registry, finds morado.eth's subregistry, reads every label registered there and under each market, then resolves every name through the Universal Resolver with ensjs. Any ENS-aware tool returns the same data.
- **One key, one record.** Markets and personas use separate resolvers, because a text-key grant covers that key on every name of a resolver. The forecaster key holds a grant for `latest-forecast` on the market resolver and nothing else. Anyone can check this without a key: `node scripts/m6/ens-permissions.mjs` simulates writes from the forecaster's address.

```
allowed  eth.morado.eth latest-forecast
allowed  hbar.morado.eth latest-forecast
refused  hbar.morado.eth url (EACUnauthorizedAccountRoles)
refused  hbar.morado.eth agent-context (EACUnauthorizedAccountRoles)
refused  eth.morado.eth avatar (EACUnauthorizedAccountRoles)
refused  automated-traders.hbar.morado.eth description (EACUnauthorizedAccountRoles)
refused  automated-traders.hbar.morado.eth latest-forecast (EACUnauthorizedAccountRoles)
```

## Ask the twin, on the record

Anyone can describe a scenario at [/ask](https://trymorado.vercel.app/ask) and every trader group answers in its own words. Those answers are public and checkable like the forecasts, on a separate Hedera topic so the forecast record stays clean:

- Each free-text question that gets a model answer is written to the Ask topic with the whole answer: the question, every group's action, intensity and reason, the call, the model, whether it was a preset or free text, and the time. A long answer spans several HCS chunks; the page shows "Sealed on Hedera, message N" with a HashScan link.
- The 8 preset scenarios are sealed once, when they are generated. A repeat of a cached question shows the first answer's seal and writes nothing new.
- The page says before you ask that questions are public on Hedera.
- The topic's only submit key is its own testnet account, the only Hedera key on Vercel. It has no admin key, so nobody can change or delete it. At most 18 free-text seals a Pacific day, the same as the free-text cap, counted on the topic itself so the cap holds across server instances. If the account runs low on HBAR, the twin still answers and skips the seal.

Code: [`site/lib/ask-seal.js`](site/lib/ask-seal.js), [`ledger/ask.mjs`](ledger/ask.mjs), [`scripts/ask/`](scripts/ask/).

## Who would pay, and how

- **Market makers and LP managers** would pay for the crowd forecast: a read on who is about to buy or sell over the next 6 hours, delivered before the window opens.
- **Hooks, vaults and other agents** would pay per call for a fee or risk signal, the way MoradoFeeHook and the agent use it today.
- **The sealed record is the proof.** Anyone can claim a forecast works. Morado's track record sits on Hedera, timestamped before each outcome, and stays free to read, so a buyer can check it before paying.

The paying part is live, not a slide. [`/api/forecast/latest`](site/app/api/forecast/latest/route.js) sells each market's forecast for the open window and the next one, with its calibrated confidence and where it is sealed, for 0.05 HBAR a call over x402 (Hedera testnet, x402.org facilitator, no account or API key). Morado's own agent is its first paying customer: every window it buys the forecast it trades on, checks it against HCS, and writes the payment's transaction ID into its decision record. The payments go to Morado's service account, `0.0.11733975`, which also pays for sealing Ask answers. A kit policy caps the agent at 0.15 HBAR a window, and a failed payment never stops it: it decides from the free HCS record and says so. What the feed sells is convenience (one call instead of a mirror-node reader and the calibration table), never access to the record, so the record stays checkable by anyone.

### From demo to real use

What is real today: the data (606,155 mainnet swaps), the forecasts and their timestamps, the scores, and the paid feed's settlement. What is a demo: the record and the agent's trades are on Hedera testnet, and the hook pool on Sepolia is seeded by Morado. The path, in order, with the condition for each step:

1. **Keep sealing and scoring in public.** Nothing changes in the method. Every window adds a held out data point nobody could have tuned on.
2. **Charge for real only when the record earns it.** The backtest says the twin does not beat persistence yet ([The measured result](#the-measured-result)). The feed moves to mainnet HBAR when the live record beats persistence and momentum on the same windows, with intervals that do not overlap. Until then a buyer should not pay for it, and the record shows why.
3. **Let others act on it behind the same gate.** A hook, vault or agent uses a call only when that kind of call has proven itself, the rule MoradoFeeHook and the agent already follow. The volatility band against the statistics-only crowd is the first candidate: it scores higher in both markets.
4. **Move the record to mainnet.** The topic and the agent move to Hedera mainnet with the same code; the data already comes from mainnet.
5. **Settle on quality, not only on delivery (not built).** Today a buyer pays for delivery, and delivery is checked against the sealed record. The next step is a forecaster bond: Morado stakes on each sold forecast, and the buyer is refunded from the stake when the score message on HCS says it missed. The score is already written by the same rules for every window, so the settlement needs no new oracle.

## The measured result

<!-- backtest:start -->
**BACKTEST.** 12 months of 6-hour windows per market (Dec 4 2025 to Dec 3 2026). The first 8 months train the thresholds and calibration; the last 4 (from Aug 4 2026) are test only. The twin answered a sample of 60 test windows per market (the 30 largest moves and 30 at random), several windows per call within the free model quota, in GitHub Actions ([`backtest.yml`](.github/workflows/backtest.yml)). The baselines are scored on the same 60 windows. Hit rates with 95% intervals:

| ETH/USDC, 60 sampled test windows | Direction | Band |
|---|---|---|
| Morado's twin | 26.7% (16/60; 17.1 to 39%) | 33.3% (20/60; 22.7 to 45.9%) |
| Persistence | 38.3% (23/60; 27.1 to 51%) | 38.3% (23/60; 27.1 to 51%) |
| Momentum | 26.7% (16/60; 17.1 to 39%) | 38.3% (23/60; 27.1 to 51%) |
| Statistics-only cohorts (the same groups, no model) | 26.7% (16/60; 17.1 to 39%) | 16.7% (10/60; 9.3 to 28%) |

| HBAR/USDC, 60 sampled test windows | Direction | Band |
|---|---|---|
| Morado's twin | 38.3% (23/60; 27.1 to 51%) | 38.3% (23/60; 27.1 to 51%) |
| Persistence | 30.0% (18/60; 19.9 to 42.5%) | 63.3% (38/60; 50.7 to 74.4%) |
| Momentum | 25.0% (15/60; 15.8 to 37.2%) | 63.3% (38/60; 50.7 to 74.4%) |
| Statistics-only cohorts | 25.0% (15/60; 15.8 to 37.2%) | 30.0% (18/60; 19.9 to 42.5%) |

What this says: on ETH the twin does not beat persistence on direction or band. On HBAR it has the highest direction hit rate, but its interval overlaps persistence's, so that is not a proven edge; on HBAR band it loses clearly to persistence and momentum. On band it scores above the statistics-only cohorts in both markets (the same groups with no model), though the intervals overlap on HBAR. Three classes each, so chance is about 33%. Baselines on all 488 test windows, direction: ETH persistence 34.4%, momentum 29.3%, statistics-only 33.8%; HBAR persistence 30.1%, momentum 27.5%, statistics-only 31.6%. After the sample, the same workflow keeps running daily on every other test window, including after submission; that extended run appears in [docs/RESULTS.md](docs/RESULTS.md) and does not change the sampled numbers. Full tables: [docs/RESULTS.md](docs/RESULTS.md), generated by `node backtest/run.mjs report`.
<!-- backtest:end -->

**LIVE.** Every forecast is sealed on HCS before its window and scored after it, with persistence and momentum scored on the same window. The live tally is on the [record page](https://trymorado.vercel.app/record), read from the mirror node, never typed in here. I publish the result whether or not the twin wins.

### Verify the inputs

One HCS message (type `inputs`, [message 1 on topic 0.0.11734017](https://hashscan.io/testnet/topic/0.0.11734017/message/1), commit `b38c839`) holds the SHA-256 of the ETH and HBAR swap datasets (the daily `data/<market>/swaps/*.csv.gz` files, hashed as a `sha256sum` listing), the SHA-256 of each persona cards file (`personas.json` and `persona-text.json`, per market), and the commit they came from. Recompute them and compare with the record:

```sh
git checkout <commit named in the message>
node scripts/verify-inputs.mjs        # reads the message from the mirror node; exits 1 on any mismatch
# or by hand, for each market:
(cd data/eth/swaps && sha256sum *.csv.gz | sha256sum)
sha256sum data/eth/personas.json data/hbar/personas.json data/eth/persona-text.json data/hbar/persona-text.json
```

## Limitations, plainly

- Forecasts can be wrong. The record shows when.
- A persona is a simplification: a group of wallets summarized by its statistics, answered by a language model.
- One model provider (Gemini free tier, at most 18 calls a day per model), so the headline backtest uses a sample of 60 test windows per market, not all 488; the run on every test window continues after submission.
- The Uniswap v4 hook runs on Sepolia, on a pool I seeded myself.
- The agent trades on Hedera testnet with a small balance; the worst case is that balance (about 870 testnet HBAR and 84 test USDC).
- The forecast record is on Hedera testnet; the data and the forecasts come from mainnet.
- Ask the twin seals at most 18 free-text answers a day; past that, or when its account is low on HBAR, answers are shown unsealed and say so.

## Deployments

| What | Where |
|---|---|
| Forecast record (HCS topics) | Hedera testnet [`0.0.11734017`](https://hashscan.io/testnet/topic/0.0.11734017) from the Dec 5, 06:00 UTC window (submit key 1 of the agent and 32 persona accounts); [`0.0.11726504`](https://hashscan.io/testnet/topic/0.0.11726504) before |
| Persona accounts | 32 Hedera testnet accounts, listed in [`data/persona-accounts.json`](data/persona-accounts.json) and on [/personas](https://trymorado.vercel.app/personas) |
| Ask the twin record (HCS topic) | Hedera testnet, [`0.0.11733977`](https://hashscan.io/testnet/topic/0.0.11733977) |
| Service account (Ask seals, feed payee) | Hedera testnet [`0.0.11733975`](https://hashscan.io/testnet/account/0.0.11733975) |
| Paid forecast feed (x402) | `GET https://trymorado.vercel.app/api/forecast/latest`, 0.05 HBAR a call on `hedera:testnet` |
| Agent account | Hedera testnet [`0.0.11724667`](https://hashscan.io/testnet/account/0.0.11724667) |
| MoradoFeeHook | Sepolia [`0x090544eF8afF7FA529b20CAF4760d6d7384c0080`](https://sepolia.etherscan.io/address/0x090544eF8afF7FA529b20CAF4760d6d7384c0080), source verified on [Sourcify](https://repo.sourcify.dev/11155111/0x090544eF8afF7FA529b20CAF4760d6d7384c0080) (exact match) |
| mETH, mUSD (test tokens) | Sepolia [`0xAb88a25d12785dd089287A1bDF4B9d9Daa4C6DFF`](https://sepolia.etherscan.io/address/0xAb88a25d12785dd089287A1bDF4B9d9Daa4C6DFF), [`0xCe11F109229A8e88afB0Ef1c3338a9Fb17653b2f`](https://sepolia.etherscan.io/address/0xCe11F109229A8e88afB0Ef1c3338a9Fb17653b2f), source verified on Sourcify ([mETH](https://repo.sourcify.dev/11155111/0xAb88a25d12785dd089287A1bDF4B9d9Daa4C6DFF), [mUSD](https://repo.sourcify.dev/11155111/0xCe11F109229A8e88afB0Ef1c3338a9Fb17653b2f), exact match) |
| Hook pool | Sepolia v4 PoolManager `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543`, pool id `0xb826da08c4a80e52b8e9546279fb367fc8f14de789082606f284738cadf39602` |
| ENS root | [`morado.eth`](https://sepolia.app.ens.domains/morado.eth) on Sepolia ENSv2 |
| Market resolver | `0xDA100218f2318507EB69ef252CFa3348126D9035` |
| Persona resolver | `0xA622956390cC7DA4dF2233E24d09Bd790eE6F7B4` |
| Forecaster (hook updater, latest-forecast writer) | `0x3E728958856aA41C01B4fac483a5253a6673ed52` |

Every transaction, check and gas figure is in [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md).

## Run it yourself

Node 22. Read-only checks need no keys.

```sh
npm ci
npm test                                   # unit tests
node scripts/m6/ens-permissions.mjs        # the forecaster's ENS permissions
SITE_URL=https://trymorado.vercel.app node scripts/m4/verify-fleet.mjs   # every ENS name and record
cd contracts && npm ci && forge test       # hook tests (Foundry 1.5.1)
cd site && npm ci && npm run dev           # the site; THEGRAPH_API_KEY draws the price line
```

The live jobs run in GitHub Actions ([`.github/workflows/twin.yml`](.github/workflows/twin.yml)) with secrets from the environment: score finished windows, forecast the next one, set the hook fee and the ENS record, and let the agent decide.

## Repository map

| Path | What |
|---|---|
| `collector/` | Swap pulls from The Graph and the Hedera mirror node, 5-minute bars |
| `personas/` | Wallet features, k-means, persona cards |
| `twin/` | The prompt, aggregation and the live forecast and scoring jobs |
| `ledger/` | HCS message formats and the record reader |
| `backtest/` | The 12-month backtest and its report |
| `agent/` | The Hedera agent: its rule, its Agent Kit tools and policies, the feed payer and the runner |
| `lib/` | Shared code: calibrated confidence, persona keys, fees, model-call counting |
| `scripts/` | One-off and check scripts: setup, Ask presets, input hashes, the x402 check |
| `data/` | Swap datasets, persona cards, calibration, persona accounts, model usage |
| `contracts/` | MoradoFeeHook, its tests, the deploy and ENS fleet scripts |
| `site/` | The Next.js site and the paid feed route |
| `design-system/` | Tokens and the design rules every screen follows |

## AI usage

- **In the product:** Google's Gemini (gemini-3.6-flash) answers for the personas in every forecast and in the backtest. gemini-3.8-flash wrote each persona's two-sentence description once, from its statistics, and answers Ask the twin. Every model call is counted in `data/model-usage.json` and capped at 18 a day per model.
- **In building it:** I used Claude Code as a coding assistant throughout. The plan, the decisions and every key are mine; anything that signs with my owner key I ran myself on my own machine.

## Assets

Fonts: Fraunces, Geist and Geist Mono, under the SIL Open Font License. Every image is drawn from Morado's own data. The site plays no sound.
