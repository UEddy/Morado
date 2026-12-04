# Uniswap feedback

What I used: `@uniswap/v4-core` 1.0.2 and `@uniswap/v4-periphery` 1.0.3 for MoradoFeeHook, a beforeSwap-only dynamic-fee hook on Sepolia ([`contracts/src/MoradoFeeHook.sol`](contracts/src/MoradoFeeHook.sol)); the Uniswap v3 subgraph on The Graph for 60 days and 12 months of ETH/USDC 0.05% swaps; and the v4 Sepolia deployments page for PoolManager, PoolSwapTest and PoolModifyLiquidityTest. Every point below happened during this build and is recorded in [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md).

## What worked well

- **Dynamic fees are small to build.** A pool created with `LPFeeLibrary.DYNAMIC_FEE_FLAG` (`0x800000`) and a hook that returns `fee | OVERRIDE_FEE_FLAG` from beforeSwap is the whole mechanism. My scratch test showed the PoolManager `Swap` event charging exactly the stored fee, before and after a change.
- **HookMiner** in v4-periphery found a salt for the beforeSwap-only address bits quickly, and the deterministic CREATE2 deployer made the address reproducible.
- **The Sepolia deployments page** lists PoolSwapTest and PoolModifyLiquidityTest next to the core contracts. Because of that, seeding a pool and running a test swap needed nothing but a Foundry script.
- **The v3 subgraph** was healthy and fast, and supplied the 12 months of real swaps behind the backtest.

## Where I lost time

1. **The v4 mainnet subgraph was unusable.** At the start (Dec 4), subgraph `DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G` reported `_meta.hasIndexingErrors = true`, and every entity query failed with "bad indexers ... no attestation: indexing_error", also with `subgraphError: allow`. I wanted to twin a v4 pool and had to use the v3 USDC/WETH 0.05% pool instead. A status line on the subgraphs page, or a pointer to an alternative v4 indexer, would help.
2. **Hook deployment gas on Sepolia.** Foundry's local simulation put the hook's CREATE2 deployment at 947,454 gas; Sepolia's own `eth_estimateGas` said 6,612,798. My first broadcast ran out of gas at Foundry's 2x limit. This is not a Uniswap bug, but a hook is a large contract deployed through CREATE2, and a one-line note in the hook deployment guide ("estimate against the node, not the local EVM, on Sepolia") would help the next person.

## A request

An official example of a fee hook driven by an outside signal, with a bounded, rate-limited `setFee` and an event naming the signal it followed, would be a useful template. That pattern (an updater with fixed bounds and a rate limit, plus an audit event) is what made MoradoFeeHook safe enough to drive from an off-chain forecast, and it is easy to get wrong.
