# Morado: ETHGlobal Agentic Markets build plan

Version 3, Fri Dec 4, 07:45 Lagos. Eddy replaced the earlier Morado idea (a goal-bound trading vault) with this one, because a trading agent with stop rules will be the most common entry. Nothing from versions 1 or 2 applies unless it is written here.

## 0. Ground rules

Build window: Thu Dec 3, 18:00 to **Sun Dec 6, 18:00 Lagos**. Submit by Sun 15:00.

- First commit: this plan as docs/PLAN.md.
- One milestone at a time (section 7); done only when its checks pass.
- Every fact in section 4 is re-checked at M0. If a source disagrees, stop and flag it.
- Claude Code never holds Eddy's owner keys. Steps that sign with them are handed to Eddy as labelled command blocks: Cloud (Claude Code) or Local (Eddy's WSL), one machine per block.
- Small, frequent commits authored as Eddy. No Claude attribution anywhere. AI use disclosed in the README and the form.
- No em dashes or en dashes anywhere; CI fails on U+2013 or U+2014.
- Zero spend: free tiers and testnet faucets only (D6 is testnet).
- **Do not add features outside this plan.** Intatto lost partly because it did too much. If something proves impossible, stop and propose the smallest change.
- No placeholders, no overclaims, no red marks on any explorer or registry page.

## 1. What Morado is

**One line:** Morado is a digital twin of a market's traders: it turns real swap history into a crowd of trader agents, asks them how they will react, and publishes the forecast on Hedera before the market moves.

**The problem:** every trading agent reads the same price chart. None of them can ask the people on the other side of the trade what they are about to do. Liquidity providers have the same blind spot: they set one fee and get run over when the crowd moves.

**How it works**

1. **Read the crowd.** Pull real swaps from two live mainnet pools: Uniswap ETH/USDC on Ethereum and SaucerSwap WHBAR/USDC on Hedera.
2. **Build the twin.** Group the wallets by how they actually trade (dip buyers, momentum chasers, large slow traders, frequent flippers) into personas, k chosen per market from the data (D8). Each persona is an agent with its real statistics: how often it trades, how big, and what it did after past moves.
3. **Ask the twin.** Every 6 hours, each persona sees the latest market conditions and answers: buy, sell or hold, and how hard. Weighted by each group's real share of volume, the answers become a forecast for the next 6 hours: net buying or selling pressure, and whether volatility will be low, normal or high.
4. **Commit before the outcome.** Each forecast is written to a Hedera Consensus Service topic before the 6 hours start. After they end, Morado scores the forecast against what actually happened and writes the score to the same topic. Nobody, including Morado, can edit the track record afterwards.

**Three uses, all live**

- **An agent trades on it (Hedera).** A Morado agent trades HBAR and USDC on SaucerSwap when the twin forecasts strong pressure, within fixed limits. Every trade's Hedera memo carries the HCS sequence number of the forecast it followed.
- **A pool prices itself with it (Uniswap).** A Uniswap v4 hook sets the pool's swap fee from the twin's volatility forecast: higher before the crowd is expected to move hard, lower when it is calm. LPs get paid for risk before it arrives instead of after.
- **Every persona has a name (ENS).** The crowd is an agent fleet published as an ENS subtree: each persona is a name such as dip-buyers.hbar.morado.eth whose records hold its real statistics and an endpoint to ask it a scenario directly; each market name, such as hbar.morado.eth, points to the latest forecast. The site discovers the crowd by resolving ENS, so anyone, human or agent, can find and question the market's traders by name.

**Ask the twin (the public page):** anyone can type a scenario in plain words, for example "ETH drops 8% in an hour" or "a big exchange halts withdrawals", and watch the crowd react, group by group, with the forecast that results. No wallet, no signup.

**The "can't do this otherwise" line (README line 2):** a chart can tell you what the market did. Morado asks the market's own traders what they will do next, and proves on Hedera that it said so before it happened.

**Positioning rules:** never call it a trading bot, a signal service or a stop-loss agent. It is a twin of the market's traders. Lead with the crowd and the track record.

## 2. Intatto lessons, applied

| Intatto's problem | Morado |
|---|---|
| Crowded category | Not a vault, not a trading bot with limits. Agent-based simulation exists (Gauntlet), but a crowd of LLM personas built from real wallets, with forecasts committed on Hedera before the outcome, is new |
| Proved safety, not a user problem | One named problem (nobody can ask the other side of the trade) and one measured result: forecast accuracy against simple baselines, on 12 months of history and live during the event |
| A visible red mark | Every external check green before submission (contracts verified, HCS topic public, ENS names resolving, Hedera submission validator passes) |
| No users | Ask the twin needs no wallet; any persona can be questioned by its ENS name; the site counts outside asks |
| Too much | One engine, two markets, three uses. No vaults, no bridges, no payments layer. Cut list in section 7 |
| Didn't use the sponsor's flagship | Uniswap v4 hooks (dynamic fees); Hedera HCS, memos and SaucerSwap; ENSv2 subname registry and per-record delegated permissions |

## 3. Decisions

| # | Decision | Value | Status |
|---|---|---|---|
| D1 | Name | Morado, no other names | Decided |
| D2 | The idea | Digital twin of a market's traders (this plan) | Decided, Dec 4 |
| D3 | Markets twinned | Uniswap v3 USDC/WETH 0.05% (0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640) on Ethereum mainnet; SaucerSwap V2 WHBAR/USDC 0.15% (0.0.3964804) on Hedera mainnet. The v4 mainnet subgraph was unqueryable at M0 | Decided, Dec 4 |
| D4 | Partner prizes | Hedera, Uniswap Foundation, ENS | Decided, Dec 4 |
| D5 | Hedera track | Smartest DeFi Agent only. Most Profitable Agent dropped. x402 was first left out, then added small (D19) | Decided, Dec 4 |
| D6 | Where the agent trades | Hedera testnet (qualifies fully for Smartest DeFi; zero cost). The agent acts on forecasts made from real mainnet data but trades in SaucerSwap's testnet pool with test USDC 0.0.5449; the README says so plainly | Decided, Dec 4 |
| D7 | Where the hook pool lives | Ethereum Sepolia (Uniswap v4), a pool Morado seeds, driven by the mainnet ETH twin | Recommended |
| D8 | Persona count | k chosen per market from the data, at most about one persona per 10 active wallets; the same method for both markets; k reported | Decided, Dec 4 |
| D9 | Forecast | Every 6 hours, for the next 6 hours: net pressure (buy, sell, neutral, with size) and volatility band (low, normal, high). Both markets in one model call (4 calls a day) | Decided, Dec 4 |
| D10 | Model | Gemini free tier (5 RPM, 20 RPD per model; Morado never exceeds 18 a day per model, tracked in data/model-usage.json). gemini-3.6-flash: live forecasts and the backtest. gemini-3.8-flash (separate quota): persona descriptions and ENS labels (one batched call) and Ask the twin | Decided, Dec 4 |
| D11 | Hosting | Vercel Hobby (site), GitHub Actions cron every 6 hours (forecast, scoring, agent, fee update, ENS forecast record) | Decided, Dec 4 |
| D12 | Video | 2 to 4 minutes, Eddy's own voice, real screen recordings, no speed-up | Decided |
| D13 | ENS | morado.eth on Sepolia ENSv2; one subname per market and per persona | Decided, Dec 4 |
| D14 | Crowd weighting | Forecasts weight personas by volume share. Site and README show each crowd by volume share and by wallet count side by side, and say plainly that in HBAR 18 automated wallets carry about 91% of volume | Decided, Dec 4 |
| D15 | Persona accounts | Each persona signs its own answer from its own Hedera account (32, keys from one seed); new forecast topic 0.0.11734017 with a 1-of-33 key, from the Dec 5, 06:00 UTC window. Makes "the crowd answered first" checkable per persona | Decided, Dec 4 |
| D16 | Ask on the record | Ask answers sealed on their own topic (0.0.11733977), so public questions never mix with the forecast record | Decided, Dec 4 |
| D17 | Agent Kit | The agent runs on Hedera Agent Kit v4: limits as kit policies, swap as a custom plugin | Decided, Dec 4 |
| D18 | Confidence gate and sizing | The agent and the hook act only on calls whose calibrated confidence (training windows only) reaches the training base rate; the agent sizes trades 10% to 25% by the margin | Decided, Dec 4 |
| D19 | x402 | One paid route, the forecast feed, 0.05 HBAR a call on Hedera testnet; the agent is its first customer, checks what it buys against HCS, and is capped at 0.15 HBAR a window by a kit policy. The record stays free. Hook and personas untouched | Decided, Dec 4 |

## 4. Verified stack facts (Dec 4, re-check at M0)

**Data**

- Uniswap: The Graph's free plan gives 100,000 queries a month with an API key from Subgraph Studio (Eddy creates the key). Uniswap's v3 and v4 mainnet subgraphs are listed on developers.uniswap.org. Use the swap entity's transaction origin as the trader's wallet. Pick the pool with the most volume (v3 0.05% or v4) at M0 and record it.
- Hedera: the mirror node REST API is free with no key. GET /api/v1/contracts/{contractIdOrAddress}/results/logs returns a pool's event logs with pagination. SaucerSwap's own REST API needs no key (corrected at M0); Morado still uses the mirror node so every number comes from the ledger.
- SaucerSwap V2 WHBAR/USDC on mainnet: Dexscreener lists a V2 pool at 0xC5B707348dA504E9Be1bD4E21525459830e7B11d with about 5.3M USD liquidity. M0 confirms the address through SaucerSwap's factory getPool and records the fee tier.
- Reference prices for scoring come from the same swaps (pool prices), so the twin is scored against the market it models.

**Contracts and chains**

- Uniswap v4 on Ethereum Sepolia: PoolManager 0xE03A1074c86CFeDd5C142C4F04F1a1536e203543, StateView 0xe1dd9c3fa50edb962e442f60dfbc432e24537e4c, PositionManager 0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4. Re-check on developers.uniswap.org.
- Dynamic fees: a pool's dynamic-fee capability is fixed when the pool is created; a hook can return a fee from beforeSwap that overrides the LP fee for that swap. M0 reads the exact flag constants and the maximum fee from v4-core's LPFeeLibrary source and records them. The hook address must carry the right permission bits (mine the salt with v4-periphery's HookMiner).
- SaucerSwap V2 on Hedera mainnet: SwapRouter 0.0.3949434, QuoterV2 0.0.3949424, Factory 0.0.3946833, WHBAR token 0.0.1456986, Circle USDC 0.0.456858. Testnet IDs, which the agent uses (D6): SwapRouter 0.0.1414040, WHBAR token 0.0.15058, test USDC 0.0.5449.
- HCS: one public topic for forecasts and scores. Trades use the Hedera transaction memo to reference the forecast's sequence number.
- ENSv2 on Sepolia: names are tokens in a Permissioned Registry; every permission runs through Enhanced Access Control; the Permissioned Resolver supports per-record roles, so an account can be allowed to set one text key and nothing else. ENS docs name the delegation function differently across pages (grantSetterRoles, grantTextRoles, authorizeTextRoles): M0 reads the deployed contract's ABI and uses what is actually there. Current Sepolia addresses come from the Deployments section of docs.ens.domains.

**Packages (re-pin at M0):** @hiero-ledger/sdk, @hashgraph/hedera-agent-kit, viem, @ensdomains/ensjs, @uniswap/v4-core, @uniswap/v4-periphery, @openzeppelin/contracts, next, motion, d3. Foundry current stable. Hedera Skills (including the submission validator) and the Hedera Docs MCP installed at M0, plus Uniswap's AI skills (recommended in Uniswap's own Agentic Markets workshop) for the v4 hook work; addresses taken from the deployments list on developers.uniswap.org, as that workshop advised.

**M0 checks (all before anything else)**

1. Pull 1,000 recent swaps from each pool and confirm each has wallet, direction, size, price and time.
2. Confirm the SaucerSwap pool address and fee tier on mainnet.
3. Confirm Gemini model ID and its free-tier limits in AI Studio; one batched persona call returns valid JSON for 40 personas.
4. Read LPFeeLibrary constants; a scratch hook that overrides the fee passes a local Foundry test.
5. Create the HCS topic; submit and read back one message through the mirror node.
6. One small SaucerSwap swap from the agent account (network per D6), with a memo.
7. Register morado.eth on Sepolia ENSv2, create one test subname, set a text record, grant a second account permission to set only one text key, and confirm that account can set that key and is refused on any other. Resolve it from the site code with ensjs.

## 5. Architecture

| Piece | What it does |
|---|---|
| Collector | Pulls swaps from both pools on a schedule (The Graph for Uniswap, mirror node for SaucerSwap); stores them as files in the repo's data folder and in a small database (SQLite file or Vercel KV free tier, chosen at M0) |
| Personas | Builds wallet features, clusters wallets (k-means, fixed seed), writes one persona card per cluster: real statistics plus a short plain-words description generated once |
| Twin | Every 6 hours, sends both markets' persona cards and market contexts to the model in one batched call; each persona answers buy, sell or hold with intensity; aggregates by real volume share into the forecast |
| Calibrator | Maps raw persona pressure to expected flow using the backtest's training period only; stored and published |
| Ledger | Writes each forecast to HCS before its window starts; scores it when the window ends; writes the score |
| Agent (Hedera) | Trades WHBAR/USDC on SaucerSwap from strong forecasts within fixed limits; memo references the forecast |
| MoradoFeeHook (Sepolia) | Uniswap v4 hook; returns the current fee from beforeSwap; fee updated every 6 hours from the ETH twin's volatility band |
| ENS fleet | morado.eth subtree on Sepolia: one name per market and per persona; the forecaster key may set only the latest-forecast record |
| Site | The crowd (resolved from ENS), the forecast, the track record, Ask the twin, the agent's trades, the hook pool's fee |

### 5.1 Personas

- Wallet features over the last 60 days: trades, median size, share of volume, buy share after a 1-hour drop of 1% or more, sell share after a 1-hour rise of 1% or more, how fast it trades after a move, active hours.
- Wallets with fewer than 3 trades are pooled into one "occasional traders" persona.
- k-means with a fixed seed; k chosen per market from the data with at most about one persona per 10 active wallets, the same method for both markets (D8). Each persona card holds the cluster's statistics, its volume share, and a 2-sentence description the model writes once from those statistics.
- Persona cards are published on the site and in the repo, so anyone can see who is in the crowd.

### 5.2 Forecast

- Context given to the twin each hour: returns over 1, 6 and 24 hours, volume against its 7-day average, the largest recent trades. Ask the twin adds the user's scenario text.
- Each persona answers {action, intensity 0 to 1, one-line reason}. Pressure = sum over personas of direction × intensity × volume share.
- Volatility band from the share of personas acting strongly, calibrated on the training period.
- One model call every 6 hours covers both markets (4 a day on gemini-3.6-flash). Ask the twin runs on gemini-3.8-flash: preset scenarios are precomputed; free text is capped at a few a day and cached by scenario. A shared counter refuses any request past 18 a day per model.

### 5.3 Ledger and scoring

- Forecast message on HCS: market, window start and end, pressure, band, persona answers hash, model ID, calibration version. The persona answers themselves (with reasons and the context they saw) go on the same topic just before it, so anyone can check the hash.
- Score message after the window: actual net flow and realized volatility from the pool's own swaps, hit or miss for direction and band.
- Site and README read the track record only from the mirror node.

### 5.4 Agent on Hedera

- Holds a small WHBAR and USDC balance in its own Hedera account (network per D6).
- Rule: strong buy pressure and band not high: buy WHBAR with USDC. Strong sell pressure: sell WHBAR. Otherwise hold. Size 10% to 25% of the balance by calibrated confidence; below the base rate, hold (D18). Max 6 trades a day, max 1% slippage from the quote.
- Before deciding, it buys the forecast from the paid feed over x402 and checks it against HCS (D19).
- Every swap's memo: "morado forecast <HCS sequence number>".
- Its trades and profit and loss are shown on the site next to the forecasts that drove them.
- Limits live in code and the account holds only the small balance; the README states the worst case is that balance.

### 5.5 MoradoFeeHook

- Permissions: beforeSwap only. Pool created with the dynamic-fee flag.
- beforeSwap returns the stored fee with the override flag.
- setFee(fee, hcsSeq): only the updater address; fee within [minFee, maxFee] set at deploy; at most one change per hour; emits the HCS sequence number of the forecast it followed.
- Defaults: low band 0.05%, normal 0.30%, high 1.00%.
- Foundry tests: only the updater can set; bounds hold; rate limit holds; swaps pay exactly the stored fee; no other hook permission is set.
- The site shows the pool's fee next to the volatility that actually followed.

### 5.6 ENS fleet

- morado.eth on Sepolia ENSv2. Market names: eth.morado.eth and hbar.morado.eth. Persona names under each market, for example dip-buyers.hbar.morado.eth; labels come from the persona cards, lowercase, unique, and published in the repo.
- Persona records: description (the 2-sentence card), volume share, the key statistics as a JSON text record, agent-endpoint[web] pointing to Ask the twin for that one persona (ENSIP-26).
- Market records: agent-context (what the twin is and how to read it), the latest forecast's HCS sequence number and window, agent-endpoint[web].
- Permissions: Eddy's owner key creates the names and static records once. The two market names are served by their own resolver and personas by a second resolver, because a text-key grant covers that key on every name of a resolver (M0). The forecaster key is granted grantSetterRoles permission for only the latest-forecast text key on the market resolver, and nothing else. The README shows the grant and a refused attempt to set any other record.
- No hard-coded values: the site lists personas by resolving the subtree; a judge can resolve any persona name with any ENS-aware tool and get the same data.
- Persona statistics change only when personas are rebuilt; the 6-hourly write is one record per market, so gas stays small.

## 6. Proof (the measured result)

**Backtest (labelled BACKTEST).** 12 months of 6-hour windows for both markets (Dec 4 2025 to Dec 3 2026). First 8 months: training; the band thresholds and the calibrator use training windows only. Last 4 months (from Aug 4 2026): test only, never seen during building. Backtest personas are built from the 60 days before the test period (Jun 5 to Aug 3 2026), so no test-period wallet behaviour leaks in; live personas use the latest 60 days. The twin runs on gemini-3.6-flash for a stratified sample of about 60 test windows per market (the largest-move windows plus a random draw), several windows per call, spread over Fri, Sat and Sun within the daily cap. The baselines run on every test window and on the same sample. Report direction hit rate and band hit rate for:

1. Morado's twin
2. Persistence (the next 6 hours look like the last 6)
3. Momentum (pressure follows the last 6 hours' return)
4. Statistics-only cohorts (the same clusters, no model, each acting on its historical averages)

Baseline 4 answers the judge's question "why do you need an LLM?". Results are published as they come out, including if the twin loses; the headline number is never written before the run.

**Live (labelled LIVE).** Every forecast from Sat 06:00 committed on HCS and scored automatically, every 6 hours: about 5 per market by submission.

## 7. Schedule (Lagos time)

| Milestone | Window | Check |
|---|---|---|
| M0 Kickoff | Fri 08:00 to 10:00 | Repo, plan committed, CI green, all M0 checks recorded in docs/DEPLOYMENTS.md |
| M1 Data and personas | Fri 10:00 to 16:00 | 60 days of swaps per market stored; persona cards for both markets generated and committed |
| M2 Twin and ledger | Fri 16:00 to 22:00 | One live forecast per market on HCS; scoring job writes a score; backtest harness runs on a small slice. Feedback session Fri 19:00: show the crowd and one committed forecast |
| M3 Site (overnight, no signing) | Fri 22:00 to Sat 06:00 | Section 8 pages on live data, desktop and Android Chrome |
| M4 Hook, agent, ENS | Sat 06:00 to 12:00 | Hook tests green and deployed on Sepolia with a seeded pool; agent trading on SaucerSwap with memos; morado.eth fleet registered, forecaster limited to its one record, site resolving the crowd from ENS |
| M5 Launch and backtest | Sat 12:00 to 20:00 | Full backtest published in docs/RESULTS.md; Ask the twin public from 14:00; Eddy posts on X and Discord and answers people |
| M6 Docs and checks | Sat 20:00 to Sun 08:00 | README, JUDGES.md, SECURITY.md, FEEDBACK.md (Uniswap), FINALIST.md; hook verified on Etherscan and Sourcify; Hedera submission validator green; every ENS name resolves; every external check green |
| M7 Video | Sun 08:00 to 14:00 | Recorded by Eddy and uploaded by 14:00 |
| M8 Submit | Sun 14:00 to 15:00 | Checklist in section 9; Uniswap feedback form submitted |

**Cut order if time runs short:** Ask the twin free text (keep preset scenarios); per-persona ask endpoint (keep persona names and records); the second market (keep the one with the better backtest, and its prize). **Never cut:** personas from real wallets, forecasts committed on HCS before the outcome, scoring, the backtest against baselines, the SaucerSwap agent, the v4 hook, the ENS fleet with the delegated forecast record.

**Not in this build:** vaults, cross-chain transfers, x402 beyond the one paid feed (D19), ERC-8004, user deposits, a second model as screener, try-it wallets.

## 8. Site and the judge path

| Time | What the judge sees |
|---|---|
| 0 to 15 s | One line of problem, one line of product. The crowd: every persona as a point, sized by real volume share, coloured by its latest answer, reacting as the last hour's forecast plays |
| 15 to 45 s | The current forecast for each market with its HCS link, and the track record: forecast against what happened, scored, with the baselines beside it |
| 45 to 75 s | Ask the twin: type a scenario, watch each group answer in plain words, see the resulting forecast; tap any persona to see its ENS name and question it alone |
| 75 to 100 s | The uses: the agent's SaucerSwap trades with memos; the Uniswap pool's fee against realized volatility |
| 100 to 120 s | Proof: backtest table, the ENS subtree with its delegated forecast record, contract verification, the HCS topic |

Pages: / , /market/eth, /market/hbar, /ask, /record (full HCS track record), /personas, /how (prompts, code and calibration linked), /status (last forecast, last score, data freshness).

Every number is read live from the mirror node, the chain or the stored data. Empty, loading, error and stale-data states designed for every panel. Footer: not financial advice; forecasts can be wrong, and the record shows when.

## 9. Prizes and submission

| Prize | Requirement | Where Morado meets it |
|---|---|---|
| ETHGlobal finalist (250 USDC solo, live round) | Live deployment, public repo, steady commits, 2 to 4 min video | Whole plan; FINALIST.md with a 4-minute live demo and prepared answers |
| Hedera: Smartest DeFi Agent ($4k / $2k / $1k) | Agent decides and executes a DeFi action on Hedera; README on decision-making; video 5 min or less | SaucerSwap trades decided by the twin; README "How Morado decides"; extras: live data, spending limits, HCS audit trail, multiple agents (the persona crowd) |
| Uniswap Foundation: From Scratch ($1.5k / $1k / $500) | Public repo; FEEDBACK.md; Uniswap feedback form linking to it; README points to contracts and lines | MoradoFeeHook, by file and line; Uniswap swap data powering the ETH twin |
| ENS: Best Integration of AI Agents with ENSv2 ($2k / $1.5k / $1k / $500) | ENS clearly improves identity or discoverability; names on Sepolia or mainnet that resolve; no hard-coded values; working live demo link | The persona fleet as an ENS subtree; every persona findable and questionable by name; the site reads the crowd from ENS; per-record delegated permission for the forecast record |

**README first screen:** the one line, the "can't do this otherwise" line, the crowd image, a link to Ask the twin, the live track record. Then: how Morado decides; backtest with all four rows; limitations stated plainly (forecasts can be wrong; persona model is a simplification; one model provider; Sepolia hook pool is seeded by Morado; small agent balance); AI usage disclosure.

**Video:** Eddy's voice, real recordings, Remotion title cards between them, target 3:30.

| Time | Beat |
|---|---|
| 0:00 to 0:20 | Problem: every agent reads the same chart; nobody can ask the other side |
| 0:20 to 0:40 | The crowd appears: thousands of real wallets become 32 personas you can read |
| 0:40 to 1:50 | Ask the twin live: type a crash scenario, watch dip buyers buy and momentum traders sell, see the forecast |
| 1:50 to 2:40 | Proof: a forecast committed on HCS, the 6 hours that followed, the score; the backtest against baselines |
| 2:40 to 3:15 | The uses: the agent's SaucerSwap trade with its memo; the Uniswap pool's fee, set only on calls the twin has proven on training data |
| 3:15 to 3:30 | The one line, the name, silence |

**Final checklist:** repo public, steady commits, gitleaks clean; site live and logged-out judge path works on desktop and Android; video uploaded; Hedera, Uniswap and ENS selected with write-ups; every ENS name resolves from the live site; Uniswap feedback form submitted; AI usage disclosed; every external check green; confirmation screenshot saved.

## 10. Rubric targets and risks

| Criterion | Target | What earns it |
|---|---|---|
| Technicality | 9 | Two data pipelines across two chains, wallet clustering, a batched persona simulation, calibration with a held-out test set, a v4 dynamic-fee hook, commit-before-outcome on HCS, an ENSv2 subtree with per-record delegation |
| Originality | 9 | A twin of a market's real traders, each addressable by name, with a public, uneditable forecast record driving both an agent and a pool's fee |
| Practicality | 9 if the backtest beats the baselines; 7.5 if not | Live mainnet data, live forecasts, real Hedera trades, no wallet needed to use it |
| Usability | 9 | Ask in plain words; the crowd is readable at a glance; any persona one tap or one ENS lookup away |
| WOW | 9 | Watching a crowd built from real wallets react, then seeing the market do what it said |

| Risk | Mitigation |
|---|---|
| The twin doesn't beat the baselines | Publish it anyway; show where it wins (strong-move hours) and where it loses; the honest record still scores, and Practicality drops to about 7.5 |
| Data pulls too slow or rate-limited | 60 days, not 12 months, for personas; backtest outcomes from 5-minute aggregates; cache everything as files |
| Model free-tier limits | 4 forecast calls a day for both markets; sampled, batched backtest; separate quota for writing and asks; hard cap of 18 a day per model |
| Hook permission or fee-flag mistakes | M0 check 4 before any other contract work |
| Solo scope | Cut order in section 7; nothing outside this plan |

## 11. Front end, brand and motion

**The bar:** it must look like a product Electric Capital, a16z crypto or Multicoin Capital would back on sight: a well-funded startup's product on day one, with Morado purple as its signature accent. Restraint, precision and real data carry it, the way the best-funded crypto products present themselves, never hype. Nothing generic or templated: no default component-library look, no gradient blobs, no glowing cards, no stock hero layout, no emoji icons. If a screen could belong to any other crypto app, it is not done.

**Where the ideas come from (outside software; steal the thinking, never the look)**

- **The cosmos:** the crowd is a night sky. Every persona is a star, sized by its real share of volume. Groups that trade alike form constellations, and each constellation carries its ENS name. Morado is a place you look into, not a dashboard.
- **A24 films:** stillness and atmosphere. Let the sky hold. One number carries a screen. Empty space stays empty.
- **Saul Bass:** the story told with a few flat shapes. The problem (every agent reads the same chart) is one flat line; the shift is that line breaking apart into the stars.

**Visual identity: four symbols, recognisable without the logo**

1. The star: one persona, a point of light sized by volume share.
2. The constellation line: thin strokes joining a group, labelled with its ENS name.
3. The horizon: a single line marking the 6-hour forecast window; the future sits beyond it.
4. Morado light: the one purple, used only for the twin's answer and for a forecast once it is committed on Hedera.

Rule: any screenshot, video frame or share image with the logo cropped out must still read as Morado from these four alone. Claude Code checks the site and share images against this rule before M3 passes.

**Palette and type:** near-black night as the ground; cool starlight white for text; Morado purple as the single accent, never decoration; a dim grey for sellers and holders. Fraunces for headlines, Geist for interface, Geist Mono for every number, address and hash, always tabular. WCAG AA contrast on every text pair, checked in CI.

**The home page tells one transformation, not a feature list**

- **Before:** a single flat price line, the chart every agent reads. One sentence: every trading agent reads this. None of them can ask who is on the other side.
- **The shift:** the line breaks into thousands of points that settle into the sky: real wallets, grouped into personas (k chosen from the data per D8: 20 for ETH and 12 for HBAR at M1).
- **After:** the sky answers. The current forecast appears beyond the horizon, sealed with its Hedera sequence number. Below it, the record: past forecasts against what actually happened.

**The landing page, top to bottom (the home page is a complete landing page, not just the app):**

1. **Hero:** the before, shift and after sequence above, the one-line promise, and two buttons: "Ask the twin" (primary, purple) and "See the record".
2. **The problem:** one short section, Saul Bass style, on why every agent reading the same chart is blind to the other side of the trade.
3. **How it works:** three steps drawn with the four symbols: read the crowd, ask the twin, commit before the outcome.
4. **The live sky:** both markets' crowds, real-time, with the current forecast beyond the horizon and its Hedera sequence number.
5. **The record:** forecasts against what actually happened, with the backtest beside the simple baselines, labelled BACKTEST and LIVE.
6. **What it powers:** the Hedera agent's SaucerSwap trades and the Uniswap pool's fee following the forecast.
7. **Every trader has a name:** the ENS constellation; tap any persona to resolve it and question it.
8. **Questions:** five short answers (where the data comes from, why an LLM, how forecasts are proven, what the bots finding means, what is testnet).
9. **Footer:** GitHub, the HCS topic, the contracts, the ENS root, not financial advice.

Each section has its own OG-quality composition, so any section screenshotted on its own still reads as Morado.

**Emotion, not effects**

- **Contrast:** the only bright colour on any screen is the twin's answer, so it lands.
- **Silence:** before a forecast is revealed, the sky holds still for a beat.
- **Sound:** off by default, one toggle: a low ambient bed, a soft tick as each persona answers, one clear tone when a forecast is committed. Licence-free, listed in the README.
- **Timing:** routine updates are quick and quiet; the commit and the score arriving are slow and deliberate.

**Motion (only to show something true)**

| Moment | What moves | Timing |
|---|---|---|
| First load | The flat line breaks into points that drift into constellations | about 1.8 s, once, then still |
| Ask the twin | Each persona flickers as it answers; buyers brighten purple, sellers dim | follows the answers as they arrive |
| Forecast committed | The answer crosses the horizon and takes its Hedera sequence number | 600 ms after a held beat |
| Score arrives | The past forecast and what actually happened slide together; hit or miss shown in plain words | 450 ms |
| Tap a persona | Its constellation lifts and its ENS name and records open | 300 ms |

Rules: ease-out only, no bounce, nothing loops except a very slow drift of the sky; prefers-reduced-motion swaps every animation for an instant state; animations pause when the tab is hidden; 60 fps on a Galaxy S24, measured before M3 passes. Use motion (Framer Motion's successor) for UI and canvas or WebGL for the sky; versions pinned at M0.

**Voice:** calm, short, numbers in every sentence. "Dip buyers would step in at -3%. Momentum sellers outnumber them below -5%. Net: sell pressure, high volatility, next 6 hours." Banned: moon, ape, degen, revolutionary, seamless, unleash, game-changing.

**How Claude Code builds it**

- Install Eddy's design references and check each install command against its README on the day: taste-skill (Leonxlnx/taste-skill), UI UX Pro Max (nextlevelbuilder/ui-ux-pro-max-skill), and Magic UI as a component source.
- This brief overrides whatever palette, fonts or layouts those tools suggest. Use them for their checks: the headless-browser review at several widths, the finish gate, the UX rules, anti-patterns and accessibility checks. Save this section as design-system/MASTER.md before writing any UI.
- Mobile first. Every page checked on desktop Chrome and Android Chrome (Galaxy S24) before M3 passes, with screenshots in the PR.
- Designed empty, loading, error and stale-data states for every panel.
- Share images (OG) for the home page and every persona page, generated from the same sky, so a persona shared on X is recognisable at a glance.
- The same tokens drive the Remotion title cards in the video, so the site and the video look like one product.

## Sources

- ETHGlobal Agentic Markets prize page and workshops (Pascal Rüger, Hedera, Uniswap, x402)
- Claude Opus 4.8 Build Day winners (Sim Francisco, the idea this adapts)
- The Graph pricing and Uniswap subgraphs on developers.uniswap.org
- Hedera mirror node REST API (contract logs)
- SaucerSwap developer docs (mainnet contracts); Dexscreener (WHBAR/USDC V2 pool)
- Uniswap v4 dynamic fees (developers.uniswap.org)
- Gauntlet (prior agent-based DeFi simulation)
- Gemini API rate limits
