# Deployments and M0 checks

Checked Fri Dec 4 2026, from the cloud build container unless marked Local. Scripts live in `scripts/m0/` and `contracts/`.

## Status

| # | M0 check | Result |
|---|---|---|
| 1 | 1,000 recent swaps per pool with wallet, direction, size, price, time | PASS (both pools) |
| 2 | SaucerSwap pool address and fee tier on mainnet | PASS |
| 3 | Gemini model ID, free-tier limits, one batched call for 40 personas | PASS. Pinned gemini-3.6-flash; free tier 5 RPM and 20 RPD per model (from Eddy, AI Studio); Morado stays at or under 18 a day per model |
| 4 | LPFeeLibrary constants; scratch override hook passes a Foundry test | PASS |
| 5 | HCS topic created, one message submitted and read back | PASS (Local): topic `0.0.11726504`, sequence 1, read-back matched |
| 6 | One small SaucerSwap swap from the agent account with a memo | PASS (Local): SUCCESS, memo "morado forecast 1" |
| 7 | morado.eth on Sepolia ENSv2, subname, text record, one-key delegation, ensjs resolve | PASS on Sepolia: steps 1 and 2 Local (owner key), step 3 from the cloud (forecaster key), resolved with ensjs |

## 1. Swap data

**Uniswap (Ethereum mainnet).** Subgraph IDs from developers.uniswap.org/docs/ecosystem/subgraphs/overview: v3 `5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV`, v4 `DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G`. Queried through `gateway.thegraph.com` with a bearer API key.

- v4 subgraph: `_meta.hasIndexingErrors = true`; every entity query fails with "bad indexers ... no attestation: indexing_error" (also with `subgraphError: allow`). Not usable.
- v3 subgraph: healthy, indexed to block 26,555,408.
- Chosen pool: **v3 USDC/WETH 0.05%, `0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640`**, 7-day volume 358,309,142 USD (next: 0.30% pool, 152,691,568 USD).
- `node scripts/m0/uniswap-swaps.mjs 1000`: 1,000 pulled, 1,000 complete, 446 distinct wallets (swap `origin`), 05:44 to 07:52 UTC. Price about 1,539 USDC per ETH.

**SaucerSwap (Hedera mainnet).** Mirror node `https://mainnet.mirrornode.hedera.com` (the `mainnet-public` host is blocked by the container proxy; both are public and keyless).

- Pool contract `0.0.3964804`, Swap topic `0xc42079f9...bcca67` (Uniswap V3 Swap event layout).
- `node scripts/m0/hedera-swaps.mjs 1000`: 1,000 pulled, 1,000 complete, 26 distinct wallets, 01:35 to 07:27 UTC. Wallet is the `from` of `/api/v1/contracts/results/{hash}`. Pool price 0.04955 USDC per HBAR; executed price agrees within the 0.15% fee.
- Note for M1: one result lookup per transaction took 5 min 20 s for 1,000 swaps.

## 2. SaucerSwap pool (mainnet)

- `SaucerSwapV2Factory 0.0.3946833 .getPool(WHBAR 0.0.1456986, USDC 0.0.456858, fee)` via mirror node `/api/v1/contracts/call`: fee 1500 returns `0xc5b707348da504e9be1bd4e21525459830e7b11d`; 500, 3000 and 10000 return zero.
- Pool: `0.0.3964804` = `0xc5b707348da504e9be1bd4e21525459830e7b11d`, **fee tier 1500 (0.15%)**, token0 USDC `0.0.456858` (6 decimals), token1 WHBAR `0.0.1456986` (8 decimals).

## 3. Model

- `GET v1beta/models` with the project key lists flash models including `gemini-2.5-flash` (not shut down for this key), `gemini-3.5-flash`, `gemini-3.6-flash`, `gemini-3.7-flash`, `gemini-3.8-flash`.
- `gemini-3.8-flash` and `gemini-3.7-flash`: 503 "high demand" and a header timeout at M0.
- `gemini-3.5-flash` is an alias: its responses report `modelVersion: gemini-3.6-flash`.
- **Chosen: `gemini-3.6-flash`.** `node scripts/m0/gemini-batch.mjs` with 40 synthetic persona cards and a JSON response schema: 2 of 2 runs returned 40 valid answers, 15.4 s and 17.9 s, about 6,000 total tokens per call.
- Free-tier rate limits (AI Studio, from Eddy): 5 requests per minute and 20 requests per day per model. M0 used 3 of today's requests on gemini-3.6-flash plus calls on gemini-3.5, 3.7 and 3.8 flash.
- Pinned model: `gemini-3.6-flash` for live forecasts and the backtest; `gemini-3.8-flash` for persona text and Ask the twin (D10). Daily use per model is tracked in `data/model-usage.json`.

## 4. Uniswap v4 (Ethereum Sepolia)

Addresses from developers.uniswap.org/docs/protocols/v4/deployments, all with code on Sepolia:

| Contract | Address |
|---|---|
| PoolManager | `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543` |
| StateView | `0xe1dd9c3fa50edb962e442f60dfbc432e24537e4c` |
| PositionManager | `0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4` |
| Universal Router | `0x3A9D48AB9751398BbFa63ad67599Bb04e4BdF98b` |
| Quoter | `0x68aFa8b853cAa7a2D40B0F6AEE5C4DbC147C8244` |
| PoolSwapTest | `0x9b6b46e2c869aa39918db7f52f5557fe577b6eee` |
| PoolModifyLiquidityTest | `0x0c478023803a644c94c4ce1c1e7b9a087e411b0a` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |

LPFeeLibrary (`@uniswap/v4-core` 1.0.2, identical to `main`): `DYNAMIC_FEE_FLAG = 0x800000`, `OVERRIDE_FEE_FLAG = 0x400000`, `REMOVE_OVERRIDE_MASK = 0xBFFFFF`, `MAX_LP_FEE = 1000000` (100%; fees are in hundredths of a bip).

`contracts/test/m0/ScratchFeeHook.t.sol` (beforeSwap only, returns `fee | OVERRIDE_FEE_FLAG` on a pool created with `DYNAMIC_FEE_FLAG`): the PoolManager `Swap` event charges exactly 500 and then 10000 after `setFee`. Foundry 1.5.1-stable, solc 0.8.26, cancun. 2 of 2 tests pass.

## 5. HCS (Hedera testnet)

Run Local by Eddy with `scripts/m0/hcs-topic.mjs`. The container's proxy carries HTTPS only; Hedera consensus nodes use gRPC (ports 50211/50212), so every attempt ends in DEADLINE_EXCEEDED. The container has one Hedera account in its environment, the agent account `0.0.11724667` (ED25519, 1,000 testnet HBAR); the script uses it to create the topic with its key as submit key.

Topic ID: **`0.0.11726504`** (memo "Morado forecasts and scores", ED25519 submit key of `0.0.11724667`, created at consensus `1796377363.386902104`). Test message sequence number: **1** (`{"type":"m0-test",...}`, payer `0.0.11724667`), read back through the mirror node and matched. Rechecked from the cloud on `testnet.mirrornode.hedera.com`. This topic is the live forecast record (D11); the m0-test message is ignored by readers.

HashScan: https://hashscan.io/testnet/topic/0.0.11726504

## 6. Agent swap (Hedera testnet, D6)

SaucerSwap testnet IDs from docs.saucerswap.finance/developers/contracts: SwapRouter `0.0.1414040`, QuoterV2 `0.0.1390002`, Factory `0.0.1197038`, WHBAR token `0.0.15058`. Test USDC `0.0.5449` exists on the testnet mirror node ("USD Coin", 6 decimals); it is not listed in SaucerSwap's docs.

- Factory `getPool(WHBAR, USDC 0.0.5449, fee)`: only fee **3000 (0.30%)** exists: `0x914b98992d7ed602d1f5d9084ece8160fc0e741a` (`0.0.9283328`), with recent swaps.
- QuoterV2 quote: 10 HBAR gives 22.98 test USDC (testnet prices do not track mainnet).
- `multicall([exactInput, refundETH])` simulated through the testnet mirror node: succeeds with the recipient given as an EVM alias; an ECDSA account's long-zero address is refused (INVALID_ALIAS_KEY). Gas estimate about 1.0M; the script sends 1.3M.

Transaction ID: **`0.0.11724667@1796377397.723978014`**, run Local by Eddy with `scripts/m0/saucer-swap.mjs`. Mirror node: CONTRACTCALL to SwapRouter `0.0.1414040`, result SUCCESS, memo "morado forecast 1", consensus `1796377404.068846409`; child records include the WHBAR mint and token transfers, all SUCCESS.

HashScan: https://hashscan.io/testnet/transaction/0.0.11724667@1796377397.723978014

## 7. ENSv2 (Sepolia)

Addresses from docs.ens.domains/learn/deployments, "Sepolia (ENSv2)", contracts-v2 commit `07e55a056f5b6a9c90119f501bdd05714e67dddd`; all have code on Sepolia:

| Contract | Address |
|---|---|
| RootRegistry | `0xb458d6a3a77919449d03e7a6903c26827c1ec43f` |
| ETHRegistry | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` |
| ETHRegistrar | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` |
| PermissionedResolverImpl | `0x115eb53f0c60696633855f90b138178fb40b2b2c` |
| UserRegistryImpl | `0x9bd8a88719068d09ecee662f36c0e3856708366a` |
| VerifiableFactory | `0xda70306c98e97ece36f997a21368e53298572991` |
| Universal Resolver (proxy) | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` (same in ensjs 5.4.0) |
| MockUSDC (registration payment) | `0x240b0316df57887dbbe58b586508b19e633a14aa` |

- `morado` is available; price 8.000021 MockUSDC per year, premium 0; MockUSDC `mint` is open, so registration is free. `MIN_COMMITMENT_AGE` is 60 s.
- Delegation function in the deployed resolver bytecode: **`grantSetterRoles(bytes setter, address account)`** (selector `0xccd3eaff`). `grantTextRoles` and `authorizeTextRoles` are not present.
- Scope: a `setText` grant is keyed by the text key only. It applies on **every name served by that resolver instance**; there is no per-name scoping.
- Shared defaults: a resolver serves the record of root name `0x00` only to names with no record of their own, per name and not per field. Personas will have their own records, so they would not inherit market-level values.
- Fork run (anvil fork of Sepolia, fresh test keys): `step1` (resolver and subregistry proxies, commit), `step2` (register morado.eth, create test.morado.eth, set `description`, grant `m0-delegated` to a second account), `step3Allowed` succeeds, `step3Refused` reverts with `EACUnauthorizedAccountRoles`. `node scripts/m0/ens-resolve.mjs` resolves both records through the Universal Resolver with ensjs.
- Forecaster address (from `FORECASTER_PRIVATE_KEY`): `0x3E728958856aA41C01B4fac483a5253a6673ed52`, funded by Eddy with 0.025 Sepolia ETH.

### Sepolia run

Owner `0x4Bad19d2FaE49b2af516D060A2de704FbE94F727` (an EOA, no code; key in Eddy's local keystore only). Every transaction below was checked from the cloud with `cast receipt`: status 1, sender as stated, block as stated.

| Contract | Address |
|---|---|
| morado.eth resolver (PermissionedResolver proxy) | `0x2979170f16fDf389D076bFe16682c3391c25E6b9` |
| morado.eth subregistry (UserRegistry proxy) | `0x398a6904e9Ca43f2545E3A9b63d9E04683462FE1` |

Both proxies have code and appear in the logs of their deploy transactions through VerifiableFactory.

| Step | Transaction | Block | Sender, target |
|---|---|---|---|
| 1 resolver deploy | `0x1a8e8e669ae916e051840954328065e8285c67891bb6801deedd85236ffcd1d8` | 12269329 | owner, VerifiableFactory |
| 1 subregistry deploy | `0x74f9c07d70fb643ae909e3d12769bd349ef85ea4b5551363650f79a1b8301950` | 12269329 | owner, VerifiableFactory |
| 1 commit | `0x9ffb3fb150487567e3ba04dc022a4e498ab17108331ea36dca4c18ec2946a9dd` | 12269329 | owner, ETHRegistrar |
| 2 MockUSDC mint | `0x52997c6600bc3f77a13a8a412c8a727cc3685547c00d7716ff12e7e246c1056c` | 12269337 | owner, MockUSDC |
| 2 MockUSDC approve | `0x90815607c57dc0ef94c7a0c11f1221a8d60489de23633f4a5f27800140d5b442` | 12269337 | owner, MockUSDC |
| 2 register morado.eth | `0x318264aab1735c9bc7cafb7f7c8f2c71d707cc69ace5ed84723608ba04482098` | 12269337 | owner, ETHRegistrar |
| 2 setText description | `0xcde3ac7cc7019debcd802ee676e77658d3ae09368b86d501b183cc9f720f4382` | 12269337 | owner, resolver |
| 2 grantSetterRoles | `0x9df2dcf67e28bbe97526dabf9632ecba88fcfa01846d12bef2ec19a071406979` | 12269337 | owner, resolver; decoded: setter `setText(test.morado.eth, "m0-delegated", "")`, account = forecaster |
| 2 register test.morado.eth | `0x22c34acadfd72966b6f01e3fe0f329a5f8870db8f1f696c7b062ac1d64d3666d` | 12269337 | owner, subregistry |
| 3 forecaster sets `m0-delegated` | `0xa518143405773ac5eaa17360eae9f2f8746fc9ecde4785b22a3415e2bee3c344` | 12269356 | forecaster, resolver; status 1, 152,029 gas |

Step 3 refused (forecaster key, simulated with `forge script ... step3Refused` and `cast call --from` the forecaster): `setText(test.morado.eth, "description", ...)` and `setText(test.morado.eth, "url", ...)` revert with custom error `0x4b27a133` whose arguments end with role bitmap `0x10` and the forecaster's address (the unauthorized-account error). The same key `m0-delegated` on `morado.eth` simulates successfully: on Sepolia too, a grant covers that text key on every name served by the resolver, which is why market names get their own resolver (5.6).

Two earlier step 3 attempts ran out of gas and reverted, spending only gas: `0x354f6ae16bd6869c9e94dbc85b23a7d05ce76d354bb0a202d7882c5882712f42` (block 12269348, limit 101,218) and `0xb1bb8b79f40711638f689b57ac4291fa592b6e8ce9780d8fc2f71f59e8fd67e0` (block 12269354, limit 155,720). Foundry's local simulation estimated about 69,000 gas; the write needs about 152,000 on Sepolia (the node's own `eth_estimateGas` gave 156,778). Note for M4: send ENS and hook writes with an explicit gas limit or the node's estimate, not Foundry's local one.

ensjs 5.4.0 through the Universal Resolver (`node scripts/m0/ens-resolve.mjs test.morado.eth description m0-delegated`): resolver `0x2979170f16fDf389D076bFe16682c3391c25E6b9`, `description` = "Morado M0 test subname", `m0-delegated` = "set by delegate". Forecaster balance afterwards: 0.02499999988 Sepolia ETH.

## 8. M4: MoradoFeeHook on Sepolia

Deployed from Cloud on Dec 4 with `contracts/script/hook/DeployHook.s.sol` (`ETH_PRICE=1574`, the mainnet pool price in HCS seq 2), signed by the forecaster's testnet key, which is also the hook's updater. The owner key was not used. Addresses are in `data/sepolia.json`.

| Item | Value |
|---|---|
| MoradoFeeHook | `0x090544eF8afF7FA529b20CAF4760d6d7384c0080` (CREATE2 salt `0xe35` via HookMiner; low bits `0x0080` = beforeSwap only) |
| Updater | `0x3E728958856aA41C01B4fac483a5253a6673ed52` (forecaster) |
| Bounds, initial fee | 500 to 10000, 3000 |
| mETH (Morado Test ETH, currency0) | `0xAb88a25d12785dd089287A1bDF4B9d9Daa4C6DFF` |
| mUSD (Morado Test USD, currency1) | `0xCe11F109229A8e88afB0Ef1c3338a9Fb17653b2f` |
| Pool | dynamic fee (`0x800000`), tick spacing 60, id `0xb826da08c4a80e52b8e9546279fb367fc8f14de789082606f284738cadf39602`, full-range liquidity 1e21 |

| Step | Transaction | Block | Gas used |
|---|---|---|---|
| Hook (CREATE2) | `0x36131f4c56b2b5284c2e6cbf9b7390d2e47f322854a8fa8913f32fdf8a7e1f3d` | 12269506 | 6,507,174 |
| mETH | `0xf8b0c0801ca9864e60cc2fbe21fadb2399b49ae3c518bee776ee649796de12bf` | 12269507 | 5,798,010 |
| mUSD | `0x008990a70f701a1f2002763f2455fc07c5e32ea320b4207c287a9a6b7883c7a4` | 12269508 | 5,798,010 |
| initialize | `0x9258de494d9eaa0810e947e9769c0b908b2515368c55ca446b498ce781eb903b` | 12269510 | 134,127 |
| seed liquidity | `0x911138f6ddb1667c181f5717b82b7f16fdbe8017e6c08c75ac424c97b28792b2` | 12269516 | 1,007,044 |
| test swap, 0.01 mETH | `0xd9785c482d882a6e8d1f2b90c9e976364b05e26a30d6a9ca6978b92c4d1f73e8` | 12269517 | 259,494 |
| setFee(10000, 5): ETH band high, HCS seq 5 | `0xb578f333b0203dc681dc8541d346d0fada30746aeb9882a250062aa747e9c3df` | 12269528 | 29,504 (FeeUpdated(10000, 5)) |

The test swap's PoolManager `Swap` event charged fee 3000, the stored fee. `fee()`, `updater()`, `minFee()`, `maxFee()` read back as above with `cast call`.

Gas on Sepolia: the first hook attempt (`0xca17002e58c1fbcc5188998bbcf9372f716c0d52cf8f69f1da3c0e1ef0fe7239`, block 12269495) ran out of gas at Foundry's 2x limit of 2,013,338: Foundry's local EVM puts the create at 947,454, the node's `eth_estimateGas` at 6,612,798. Sepolia now charges far more for new state than Foundry 1.5.1 models. Rule from here: Foundry scripts run with `--gas-estimate-multiplier 1000`; `agent/run.mjs` sends every write with the node's own estimate times 1.5 as an explicit limit.

## 9. M4: the morado.eth fleet on Sepolia

Run by Eddy (Local, owner key) on Dec 4 with `contracts/script/ens/EnsFleet.s.sol`, `SITE_URL=https://trymorado.vercel.app`, `FORECASTER=0x3E728958856aA41C01B4fac483a5253a6673ed52`, `--slow --gas-estimate-multiplier 1000`; resumed twice after the RPC's nonce lagged, with no failed transactions. Rehearsed first on a Sepolia fork in the cloud (same 179 transactions, same addresses).

| Item | Address |
|---|---|
| Market resolver (eth, hbar) | `0xDA100218f2318507EB69ef252CFa3348126D9035` |
| Persona resolver (32 personas) | `0xA622956390cC7DA4dF2233E24d09Bd790eE6F7B4` |
| eth.morado.eth registry | `0x606459C1B7A92204c2b1381d70d57378F48c8911` |
| hbar.morado.eth registry | `0x95dcE99E316693Df4D6F749d9Ab02e5090353642` |

Checked from the cloud (`node scripts/m4/owner-txs.mjs`, blocks 12269530 to 12269953): the owner sent exactly 179 transactions, nonces 9 to 187 with no gap (0 to 8 are M0), first `0xf42d25aac389a61ac233d2bb9826e4e704d0a3a59f6957b2837d72de8cf2b264` (block 12269715), last `0x6ebb9de3dcbe32b184345f84e529f58239efb9333c32dc70ddbbfc8f61ed8bb9` (block 12269953), every receipt status 1, 111,388,225 gas in all, at most 1,924,745 in one. By target: VerifiableFactory 4 (two resolvers, two registries), morado.eth resolver 1 (avatar), morado.eth registry 2 (the market names), market resolver 12 (per market: agent-context, agent-endpoint[web], url, latest-forecast, avatar, the forecaster's grant), eth registry 20 and hbar registry 12 (one per persona), persona resolver 128 (per persona: description, volume-share, stats, agent-endpoint[web]). That is the script's exact plan.

ensjs 5.4.0 through the Universal Resolver (`node scripts/m4/verify-fleet.mjs`): 35 names resolve (morado.eth, 2 markets, 32 personas), every record equal to the repo's data, 0 failures. `latest-forecast`: eth seq 5, hbar seq 8.

Delegation, simulated with `cast call --from` the forecaster: `setText(<market>.morado.eth, "latest-forecast", ...)` succeeds on both market names; `url` and `avatar` on the market resolver, any key on the persona resolver, and `avatar` on morado.eth all revert. The forecaster can write its one record and nothing else.

## 10. M4: the live job's fee, ENS and trade steps

`twin.yml` with the new Actions secrets `FORECASTER_PRIVATE_KEY` and `SEPOLIA_RPC_URL`, dispatched by hand with `forecast=false` (no model call):

- Run 47351323067 (Dec 4, 14:11 UTC): `Agent trade` green. For the open HBAR window (forecast seq 8: buy pressure, normal volatility) the rule spent 25% of the agent's test USDC: transaction `0.0.11724667@1796393507.131818041`, memo "morado forecast 8", SUCCESS. `Hook fee and ENS latest-forecast` failed before writing anything: reading the current record with `text(bytes32,string)` reverts on the ENSv2 PermissionedResolver. Fixed in `agent/run.mjs` by reading through the Universal Resolver with ensjs.
- Run 47351721894 (14:21 UTC): all steps green and idempotent: "hook already follows forecast 5 (fee 10000)", "eth.morado.eth latest-forecast already 5", "hbar.morado.eth latest-forecast already 8", "forecast 8 already traded".

The scheduled runs now set the fee and the ENS record and trade once per window with no further action from anyone.

### Valuing the agent, and its fees

Trades execute on Hedera testnet, but the testnet SaucerSwap pool prices HBAR far from the market (it filled this trade near $2.19 per HBAR). So every size, fee and PnL is measured at the mainnet SaucerSwap V2 WHBAR/USDC 0.15% price (pool `0.0.3964804`, `slot0` through the mainnet mirror node, at the block of the decision), less that pool's 0.15% fee (`lib/agent-pnl.mjs`). Labelled everywhere: executed on testnet, measured at mainnet prices.

Gas, from the mirror node's contract result for the trade (HIP-859 fields): `gas_limit` 1,300,000, `gas_used` 910,701, `gas_consumed` 910,701. Hedera charged the gas used, not a minimum share of the limit (HIP-1249), at 176 tinybar per gas: 1.585 HBAR. The allowance before a USDC swap is its own transaction: 1.0268 HBAR (Hedera's $0.05 at the network rate). So the trade's fees were 2.611 HBAR, $0.126 at mainnet prices: 4.4% of a $2.87 trade.

Changes in `agent/run.mjs` and `agent/rule.mjs`:
- Gas limit = the mirror node's estimate (`/contracts/call` with `estimate: true`) plus 20%; 1.1M only if it cannot simulate (a USDC swap before its allowance). A sell of 246 HBAR estimates 355,924 gas: limit 427,109, fee 0.62 HBAR, 0.25% of the trade.
- Fee rule: a trade whose expected fee (estimated gas at the network's gas price, plus the allowance for a USDC swap) is above 2% of its size, both at mainnet prices, is skipped. The seq 8 buy would have been skipped under it.
- Every HBAR forecast gets exactly one `agent` message on HCS: the trade with its transaction ID, a hold with its reason, or a skip with its reason, plus the mainnet price, balances, size and fees. The seq 8 trade, made before this, was recorded from the chain as HCS sequence 9 (run 47354779215), priced at the mainnet block of the trade: $0.048267.

## 11. M3 to M6: the site, live baselines and checks

### The site reads everything live

https://trymorado.vercel.app (Vercel, root `site`, Next.js 16.5.0, Node 22). Pages: `/`, `/market/eth`, `/market/hbar`, `/ask`, `/record`, `/personas`, `/personas/<market>/<label>` (each with its own share image), `/how`, `/status`. Sources, read on the server with at most 60 s of caching (300 s for ENS pages):

| Data | Source | Code |
|---|---|---|
| Forecasts, answers, scores, agent decisions | Hedera testnet mirror node, topics `0.0.11726504` and `0.0.11734017` (`ledger/topics.mjs`) | `site/lib/record.js` |
| Markets and personas | ENS on Sepolia: ETHRegistry `getSubregistry("morado")`, each registry's `LabelRegistered` events from block 12269000, records through the Universal Resolver (ensjs 5.4.0) | `site/lib/ens.js` |
| Hook fee and its changes | Sepolia, `fee()`, `lastUpdate()`, `lastHcsSequence()` and `FeeUpdated` logs from the deploy block | `site/lib/hook.js` |
| HBAR in USD | Mainnet mirror node, `slot0` of SaucerSwap V2 WHBAR/USDC 0.15% | `site/lib/hbar.js` |
| The price line | The Graph, Uniswap v3 hourly closes (`THEGRAPH_API_KEY` on Vercel) | `site/lib/prices.js` |
| Backtest | `data/backtest/results.json`, written by `node backtest/run.mjs report` | `site/components/Results.js` |

Sepolia RPC: `SEPOLIA_RPC_URL` if set on Vercel, otherwise `https://ethereum-sepolia-rpc.publicnode.com` (keyless). ENS discovery checked from the cloud on Dec 4: 35 names (morado.eth, 2 markets, 20 + 12 personas) in about 1 s; the M0 name `test.morado.eth` is skipped because it has no market records.

Checked on a production build at 375 and 1440 px in both themes, every page: no console errors, no horizontal scroll. Every panel has a stated failure state (a source that does not answer is named and nothing stale is shown as fresh).

### Live baselines

From commit `2c74154` (on main at 15:22 UTC Dec 4, before the first window closed), every score message also carries `baselines`: persistence and momentum for the same window as `[direction, band]`, from the 6 hours before it and the backtest's training-only thresholds (momentum's from `data/backtest/windows.json`). The record page compares the twin with both on the same windows.

### The forecaster's ENS permissions, on Sepolia

`node scripts/m6/ens-permissions.mjs` simulates `setText` from the forecaster's address at block 12270326 (no transaction is sent):

| Name | Key | Result |
|---|---|---|
| eth.morado.eth | latest-forecast | allowed |
| hbar.morado.eth | latest-forecast | allowed |
| hbar.morado.eth | url | refused, `EACUnauthorizedAccountRoles` (`0x4b27a133`) |
| hbar.morado.eth | agent-context | refused, `EACUnauthorizedAccountRoles` |
| eth.morado.eth | avatar | refused, `EACUnauthorizedAccountRoles` |
| automated-traders.hbar.morado.eth | description | refused, `EACUnauthorizedAccountRoles` |
| automated-traders.hbar.morado.eth | latest-forecast | refused, `EACUnauthorizedAccountRoles` (persona resolver, no grant) |

### Contract verification

Etherscan and Sourcify are not reachable from the cloud container (egress proxy, 403), and Etherscan needs Eddy's API key, so both run Local. Checked from the cloud first: `forge build` (Foundry 1.5.1, solc 0.8.26, via-IR, 44,444,444 runs, `bytecode_hash = "none"`) reproduces the on-chain creation code exactly. The hook's CREATE2 input (`0x36131f4c...`) equals salt + creation code + constructor arguments `(0xE03A1074c86CFeDd5C142C4F04F1a1536e203543, 0x3E728958856aA41C01B4fac483a5253a6673ed52, 500, 10000, 3000)`, and mETH's creation input equals creation code + `("Morado Test ETH", "mETH", 1e27)`.

Result (Local, Eddy, Dec 4): Sourcify verification, exact match for all three contracts.

| Contract | Address | Sourcify |
|---|---|---|
| MoradoFeeHook | `0x090544eF8afF7FA529b20CAF4760d6d7384c0080` | exact match, [https://repo.sourcify.dev/11155111/0x090544eF8afF7FA529b20CAF4760d6d7384c0080](https://repo.sourcify.dev/11155111/0x090544eF8afF7FA529b20CAF4760d6d7384c0080) |
| mETH | `0xAb88a25d12785dd089287A1bDF4B9d9Daa4C6DFF` | exact match, [https://repo.sourcify.dev/11155111/0xAb88a25d12785dd089287A1bDF4B9d9Daa4C6DFF](https://repo.sourcify.dev/11155111/0xAb88a25d12785dd089287A1bDF4B9d9Daa4C6DFF) |
| mUSD | `0xCe11F109229A8e88afB0Ef1c3338a9Fb17653b2f` | exact match, [https://repo.sourcify.dev/11155111/0xCe11F109229A8e88afB0Ef1c3338a9Fb17653b2f](https://repo.sourcify.dev/11155111/0xCe11F109229A8e88afB0Ef1c3338a9Fb17653b2f) |

Sourcify is not reachable from the cloud container, so these were not opened from there.

### Scheduled runs

As of 15:10 UTC Dec 4, GitHub had not fired any scheduled `twin.yml` run: the 11:25 and 12:35 UTC schedules were missed although the workflow was on main from 10:21 UTC. Every run so far was dispatched by hand. A check after each scheduled time dispatches the same workflow when the schedule has not fired; a dispatched forecast replaces the scheduled one, so the model budget is unchanged.

Later on Dec 4 GitHub did fire schedules, but late: the 17:25 run started at 19:48 UTC. So each window now has four forecast attempts in `twin.yml` (5 h 05, 3 h 35, 2 h 05 and 35 min before it opens), plus the dispatch check. The first attempt that runs seals the window; every later one finds the window on the record and stops before the model call, so there is still one model call per window and four a day. A run reads the record only once the mirror node is less than 60 s behind (it waits up to 3 minutes, else stops without a model call), so a run queued right behind the one that sealed the window sees that forecast. A run that finds the window sealed is green even when it starts after the window opened; only an unsealed window within 5 minutes of opening fails the run.

### Backtest progress

On Dec 4 the twin answered 30 training windows and 2 of the 60 sampled test windows per market (8 calls). From Dec 5 the batches run in GitHub Actions (`.github/workflows/backtest.yml`, daily at 09:05 UTC with a 15:05 retry, up to 14 calls a day, keeping 4 for live forecasts), so they depend on no single machine. They answer the remaining 116 windows, at 10 windows a call (12 calls), falling back to 8 if any answer is invalid. Every window is checked: each persona answers exactly once with a valid action and an intensity in [0, 1]; an invalid window is answered again. `docs/RESULTS.md` and the record page say PARTIAL until every sampled window is answered. Once the sample is complete, the same workflow goes on to every other test window (`ask --all`, 488 per market, about a week at the free quota), after submission. The headline stays the sampled result; the twin's all-test column in `docs/RESULTS.md` shows its progress and is filled in only when every test window is answered. Each run commits only generated files (answers, usage count, `docs/RESULTS.md`, `results.json`) to main after `npm test` passes.

## 12. Ask the twin on Hedera

Every free-text answer from Ask the twin, and each preset once, is sealed on its own HCS topic, separate from the forecast record (`0.0.11726504`, then `0.0.11734017`).

### Keys and accounts

- The Ask account's key is made on Eddy's machine (`scripts/ask/new-key.mjs`: writes `.env.ask`, prints only the public key). Its private key goes only to Vercel (`ASK_HEDERA_PRIVATE_KEY`, with `ASK_HEDERA_ACCOUNT_ID`) and to the GitHub Actions secret `ASK_HEDERA_PRIVATE_KEY` for sealing presets. The agent key and the forecast topic's key are never on Vercel.
- `ask.yml` (`setup`) creates the account from that public key, funded with 10 testnet HBAR by the agent, and the topic with that key as its only submit key and no admin key, then I record both in `ledger/ask-config.mjs`.
- Done Dec 4, run [47413955142](https://github.com/UEddy/Morado/actions/runs/47413955142): account `0.0.11733975` (10 testnet HBAR, key = the public key Eddy made locally) and topic `0.0.11733977` (memo, submit key that account's ECDSA key, no admin key, auto-renew paid by the agent), checked on the mirror node.

### Message

`{"type":"ask","kind":"free"|"preset",...}`: question, market, time, the forecast-record message it was asked against, model and version, call (direction, band, pressure, strong share), and every group's `[id, action, intensity, reason]`. A full ETH answer is about 5 KB, so several chunks; the site shows the first chunk's sequence number. `kind` comes first so the cap check can read it from the first chunk alone.

### Limits

- At most 18 free-text seals a Pacific day (`FREE_PER_DAY`, the same as the route's free-text model cap), counted from first chunks on the Ask topic through the mirror node, so the cap holds across Vercel instances, plus an in-memory count in case the mirror lags.
- Under 1 HBAR in the Ask account: answer, skip the seal, say so.
- Any failure or a submit not confirmed in 12 s: answer, skip the seal, say so. Never an error page.
- Cached repeats return the first seal and write nothing. Presets are sealed once per generation; `seal-presets` skips any already on the topic.

### Hedera SDK from a Vercel function

- `@hiero-ledger/sdk` 2.91.0 (npm, latest on Dec 4) is a site dependency, listed in `serverExternalPackages` so Next loads it unbundled. The function trace for `/api/ask` includes `@grpc/grpc-js` and the SDK. `maxDuration` is 60 s.
- Vercel functions allow outbound TCP, which the SDK's gRPC to the testnet nodes on port 50211 needs. The cloud container I build in blocks that port. There, a production `next start` loaded the SDK inside the route, the submit timed out, and the answer came back unsealed with reason `timeout`, as designed.
- End-to-end on Hedera, run in GitHub Actions (`ask.yml`, `selftest`): makes a throwaway account and topic, seals a full-size ETH answer through `site/lib/ask-seal.js`, reads it back from the mirror node, checks the daily count, then deletes both. Result (Dec 4, run [47377478226](https://github.com/UEddy/Morado/actions/runs/47377478226)): a full ETH answer, 20 groups, sealed in 941 ms as 5 chunks, message 1; read back identical from the mirror node; counted as 1 free seal today; topic `0.0.11731374` and account `0.0.11731373` then deleted, their HBAR back with the agent. The first run failed only because the mirror node had not yet indexed the brand-new account, so the cap check declined to seal; the self-test now waits for it.
- The first real check on Vercel is the first free-text question after the keys are set: /ask shows the seal, /status counts it.

## 13. The agent on Hedera Agent Kit v4

- `@hashgraph/hedera-agent-kit` 4.2.0 (npm latest, Oct 28 2026; peer `@hiero-ledger/sdk` ^2.90.1, which our 2.91.0 meets). The agent runs through `HederaAgentAPI` ([`agent/kit.mjs`](../agent/kit.mjs)), with no LLM in the loop: the rule decides, the kit executes.
- HCS: every agent message (trade, hold, skip) is published with the kit's core consensus plugin, `submit_topic_message_tool`.
- Guardrails are four kit policies, checked by the kit before any swap transaction is built: Max share per trade (25%), Max trades per day (6), Max slippage (1%), Max fee share (2%, the same check and wording as `agent/rule.mjs`). A blocked swap records a skip on HCS with the policy's reason.
- Swap: `hak-saucerswap-plugin` 2.1.1 calls `swapExactTokensForTokens` on the V1-style router and quotes through the SaucerSwap REST API, which needs an API key. Our trade is a SaucerSwap V2 `exactInput` on the WHBAR/USDC 0.15% pool, so I wrapped our existing swap code as a custom plugin instead (`morado_saucerswap_v2_swap`, a `BaseTransactionTool`): same router, path, memo "morado forecast N" and mainnet-price valuation as before.
- Offline tests: `test/agent-kit.test.mjs`. Live: the scheduled twin.yml cycle after the change is listed below.

## 14. Persona accounts and the second forecast topic

- The first forecast topic, `0.0.11726504`, has the agent's key as its only submit key and no admin key, so it can never accept a persona's signature. `personas.yml` (run once by hand) gives each of the 32 personas its own testnet account, funded with 2 HBAR by the agent and named in its memo, and creates a second forecast topic whose submit key is 1 of 33 (the agent and every persona), with no admin key and the agent paying auto-renew.
- Keys: HMAC-SHA256 of the secret `PERSONA_SEED` and "morado persona <market> <label> <i>", the first valid secp256k1 value ([`lib/persona-keys.mjs`](../lib/persona-keys.mjs)). The seed is never printed or stored in the repository. Rerunning setup finds existing accounts by public key on the mirror node and creates nothing twice.
- From the window after the switch, each persona submits its own answer (`{"type":"answer",...}`) signed and paid by its own account, then the agent submits the full answers message and the forecast, which carries their hash and `answerSeqs`, the persona answers' sequence numbers. A persona that fails to submit is listed as null; the forecast still goes out. No extra model call: the answers are the ones the forecast already uses.
- Every reader joins by topic and sequence ([`ledger/topics.mjs`](../ledger/topics.mjs)); a forecast's score and the agent's decision go to the forecast's own topic. The hook's `setFee` takes the sequence number without a monotonic check, so restarting sequences on the new topic is safe; the agent also compares the hook's last update time with the forecast's.
- ENS: the forecaster may write only `latest-forecast` on the two market names, so it cannot add a persona's Hedera account to its ENS name. The accounts are listed in `data/persona-accounts.json` and on /personas. Adding them as `hedera-account` text records needs the owner key: `scripts/m6/persona-hedera-ens.mjs` prints the 32 `cast send` commands to run Local.
- Done Dec 4, run [47413959137](https://github.com/UEddy/Morado/actions/runs/47413959137): 32 accounts created (`0.0.11733976` to `0.0.11734016`, listed in `data/persona-accounts.json`), each with 2 testnet HBAR and its persona's name as memo, and topic `0.0.11734017` (submit key a threshold 1 KeyList of 33 keys, no admin key, auto-renew paid by the agent), checked on the mirror node. Forecasts move to it from the 2026-12-05 06:00 UTC window (`ledger/topics.mjs`): GitHub fired the 17:25 schedule late, at 19:48 UTC, and that run sealed the 00:00 window on the first topic before the switch was on main; earlier forecasts, their scores and decisions stay on `0.0.11726504`.

## 15. Confidence gating

Each forecast class gets a calibrated confidence from training windows only (`scripts/confidence.mjs`, written into `data/calibration.json` under `confidence`; no model calls, no test windows): the twin's hit rate for that call on its 30 answered training windows, shrunk toward the class's training base rate with 3 pseudo-windows, `(hits + 3 base) / (calls + 3)`. The threshold is that base rate, from all 972 ETH and 972 HBAR training windows. The calibration's own version (`28c139fce226`) is unchanged, so the twin, its prompts and the backtest are untouched.

- Agent: when the HBAR direction call's confidence is below its base rate, it holds and the HCS decision says `low confidence: <value> vs <threshold>` (two decimals).
- Hook: when the ETH band call's confidence is below its base rate, the fee is left unchanged (logged in the run). `latest-forecast` on ENS still updates.
- The homepage and /market pages show both confidences beside each forecast.

| Call | Confidence vs base rate (hits of calls, training) |
|---|---|
| ETH direction | buy 45% vs 33% (4 of 8), sell 43% vs 33% (5 of 11), neutral 29% vs 33% (3 of 11) |
| ETH band | low 38% vs 33% (4 of 10), normal 36% vs 33% (4 of 11), high 17% vs 33% (1 of 9) |
| HBAR direction | buy 33% vs 30% (4 of 12), sell 41% vs 36% (3 of 7), neutral 29% vs 33% (3 of 11) |
| HBAR band | low 25% vs 33% (2 of 9), normal 18% vs 33% (2 of 14), high 30% vs 33% (2 of 7) |

With 30 training windows per market these are rough: only ETH buy and sell, ETH low and normal, and HBAR buy and sell clear their base rates.

## 16. Sizing, the side-by-side, and the input hashes

- **Sizing** (`agent/rule.mjs`, `sizeShare`): share = 10% + 15% x min(1, (confidence - base rate) / 0.20), from `data/calibration.json` (training windows only). On today's table: HBAR buy 33% vs 30% sizes at 11.9% of the balance, HBAR sell 41% vs 36% at 13.4%; a call 0.20 or more above its base rate would use the 25% cap. A call below its base rate is held by the gate and never sized. The reason goes on the HCS `agent` message as `sizeReason`. The kit's "Max share per trade" policy still checks 25%. A smaller trade makes the fixed network fee a larger share of it, so the 2% fee rule can skip trades the cap would have allowed.
- **/record side by side:** the HBAR twin's live hit rates against persistence and momentum, beside the agent's book against simply holding, valued at the mainnet SaucerSwap V2 price (the same `agentBook` as /market/hbar).
- **Input hashes:** `inputs.yml` (dispatch, on main) runs `scripts/inputs/publish.mjs`, which posts one `inputs` message on the current forecast topic: `sha256` of each market's swap listing (`sha256sum *.csv.gz | sha256sum`, 120 daily files, 2026-06-05 to 2026-12-03), of the four persona card files, and the commit. It posts nothing if the same hashes are already on the record. `scripts/verify-inputs.mjs` recomputes and compares. Posted Dec 4, run [47441039496](https://github.com/UEddy/Morado/actions/runs/47441039496): [message 1 on topic 0.0.11734017](https://hashscan.io/testnet/topic/0.0.11734017/message/1), commit `b38c83932df297c424561116c7aedd9d926260e2`. `node scripts/verify-inputs.mjs` at that commit prints "match" for all six hashes.

## Packages (npm, Dec 4)

| Package | Version |
|---|---|
| @hiero-ledger/sdk | 2.91.0 |
| @hashgraph/hedera-agent-kit | 4.2.0 (peer: @hiero-ledger/sdk ^2.90.1) |
| viem | 2.58.8 |
| @ensdomains/ensjs | 5.4.0 |
| @uniswap/v4-core | 1.0.2 |
| @uniswap/v4-periphery | 1.0.3 |
| @openzeppelin/contracts | 5.6.1 |
| next | 16.5.0 |
| motion | 14.14.0 |
| d3 | 7.9.2 |
| Foundry | 1.5.1-stable |
| actions/checkout, actions/setup-node | v7 |
| foundry-rs/foundry-toolchain | v1.9.2 |

## Tooling

- Hedera Docs MCP: installed in the cloud container with `claude mcp add --transport http --scope user hedera-docs https://docs.hedera.com/mcp` (docs.hedera.com/learn/getting-started/mcp-setup); connected.
- Hedera Skills: github.com/hedera-dev/hedera-skills at `8b1fccd`; installed with `claude plugin marketplace add hedera-dev/hedera-skills` and `claude plugin install hackathon-helper@hedera-skills` (skills `hackathon-prd` and `validate-submission`, the submission validator). Both live in the container's user config and are reinstalled in a fresh container.
- The Graph free plan (100,000 queries a month): not verifiable from the container (thegraph.com is not reachable). The key works against the gateway.

## Paid forecast feed (x402)

- Why: the README's "Who would pay" says agents and hooks would pay per call for the forecast. This makes that path real at the smallest scope: one paid route, and Morado's own agent as its first customer.
- Route: `GET https://trymorado.vercel.app/api/forecast/latest`, paywalled with `@x402/next` `withX402`. It returns, per market, the forecast for the window open now and the next one already sealed, each with calibrated confidence and its HCS location. Hedera testnet (`hedera:testnet`), scheme `exact`, asset HBAR (`0.0.0`), price 5,000,000 tinybar (0.05 HBAR) a call, paid to the Ask account 0.0.11733975.
- Facilitator: https://x402.org/facilitator. Its `/supported` lists `hedera:testnet` `exact` v2 with fee payer 0.0.9185802 (read from a GitHub runner on Fri Dec 4 2026, workflow `x402-check`). The facilitator pays the network fee; the payer signs a partial transfer.
- Payer: the Hedera trading agent (0.0.11724667), through Agent Kit tool `morado_x402_pay_forecast_feed`, once a window before it decides. It uses the feed's forecast for the open window only when topic, sequence, call and band match the sealed HCS message. A payment already made in the window is found on the mirror node and reused, never paid twice. A failed payment or a mismatch never blocks the decision: it then decides from HCS and records why as `x402.note`.
- Payee: the service account 0.0.11733975, which also pays for Ask seals.
- Guardrails (Agent Kit policies in `agent/kit.mjs`): payee and asset must match the configured ones, and spend is capped at 0.15 HBAR per window (`ledger/x402-config.mjs`). The client also allow-lists only HBAR on `hedera:testnet`, capped at the same figure.
- Package pins: `@x402/core`, `@x402/hedera`, `@x402/fetch`, `@x402/next` all 2.33.0. `@x402/hedera` pins `@hiero-ledger/sdk` 2.90.1, so a second SDK copy sits beside ours (2.91.0); the payer uses `@x402/hedera`'s own key and signer types.
- The record stays free on the HCS topics and the site; the feed sells one call instead of a mirror-node reader and the calibration table, never access to the record.
- First live payment, Dec 4 (workflow `x402-pay`): 0.05 HBAR from 0.0.11724667 to 0.0.11733975, transaction [`0.0.9185802@1796425583.454303440`](https://hashscan.io/testnet/transaction/0.0.9185802@1796425583.454303440), CRYPTOTRANSFER SUCCESS on the mirror node. The transaction ID starts with the facilitator's account because the facilitator pays the network fee.
- Check: workflow `x402-pay` (dispatch on main) pays the live route once and reads the settlement back from the mirror node.

## Agent funding (Dec 5)

The agent's 8.60 test USDC was too small for its own fee rule: a swap costs about $0.13 in fees, so a buy must be about $6.65 or more to stay under 2%, and at most 25% of 8.60 is 2.15. A spare testnet wallet, `0.0.11741728`, swapped 40.12 testnet HBAR for test USDC on SaucerSwap V2 testnet and sent 75 test USDC to the agent as a plain transfer ([`0.0.11741728@1796457017.397558417`](https://hashscan.io/testnet/transaction/0.0.11741728@1796457017.397558417), workflow `fund`, `scripts/fund/agent-usdc.mjs`). The agent now holds 83.60 test USDC. Its next decision records the deposit on HCS, and the book adds it to both its balance and the holding baseline, so funding is never counted as profit (`lib/agent-pnl.mjs`).
