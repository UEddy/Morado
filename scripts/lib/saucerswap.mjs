// SaucerSwap V2 helpers. IDs from docs.saucerswap.finance/developers/contracts (checked at M0).
import { encodeFunctionData, decodeFunctionResult, encodePacked, parseAbi } from "viem";

export const SAUCER = {
  testnet: {
    swapRouter: "0.0.1414040",
    quoterV2: "0.0.1390002",
    whbar: "0.0.15058",
    usdc: "0.0.5449",
    fee: 3000,
  },
};

export const routerAbi = parseAbi([
  "struct ExactInputParams { bytes path; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; }",
  "function exactInput(ExactInputParams params) payable returns (uint256 amountOut)",
  "function refundETH() payable",
  "function unwrapWHBAR(uint256 amountMinimum, address recipient) payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
]);

export const quoterAbi = parseAbi([
  "function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)",
]);

export function idToAddress(id) {
  const num = BigInt(id.split(".")[2]);
  return `0x${num.toString(16).padStart(40, "0")}`;
}

export function path(tokenIn, fee, tokenOut) {
  return encodePacked(["address", "uint24", "address"], [idToAddress(tokenIn), fee, idToAddress(tokenOut)]);
}

export async function quoteExactInput(mirror, quoterId, p, amountIn) {
  const data = encodeFunctionData({ abi: quoterAbi, functionName: "quoteExactInput", args: [p, amountIn] });
  const res = await fetch(`${mirror}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to: idToAddress(quoterId), data, block: "latest" }),
  });
  if (!res.ok) throw new Error(`quote failed: ${res.status} ${await res.text()}`);
  const { result } = await res.json();
  const [amountOut] = decodeFunctionResult({ abi: quoterAbi, functionName: "quoteExactInput", data: result });
  return amountOut;
}

// The mainnet SaucerSwap V2 WHBAR/USDC 0.15% pool (the pool the HBAR twin reads, D3). The agent trades on
// testnet, whose pool prices HBAR far from the market, so every trade and its PnL is valued at this price.
export const MAINNET_POOL = "0xc5b707348da504e9be1bd4e21525459830e7b11d"; // 0.0.3964804; token0 USDC (6), token1 WHBAR (8)
const MAINNET_MIRROR = "https://mainnet.mirrornode.hedera.com";

// USD per HBAR from the pool's slot0, at the latest block or at the mainnet block holding `atTimestamp` (seconds).
export async function mainnetHbarUsd(atTimestamp) {
  let block = "latest";
  if (atTimestamp) {
    const b = await (await fetch(`${MAINNET_MIRROR}/api/v1/blocks?timestamp=lte:${atTimestamp}&order=desc&limit=1`)).json();
    if (!b.blocks?.length) throw new Error(`no mainnet block at ${atTimestamp}`);
    block = String(b.blocks[0].number);
  }
  const res = await fetch(`${MAINNET_MIRROR}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to: MAINNET_POOL, data: "0x3850c7bd", block }), // slot0()
  });
  if (!res.ok) throw new Error(`mainnet slot0 failed: ${res.status}`);
  const sqrt = BigInt((await res.json()).result.slice(0, 66));
  const ratio = (Number(sqrt) / 2 ** 96) ** 2; // WHBAR units per USDC unit
  return 1 / ((ratio * 1e6) / 1e8);
}

// Gas estimate from the mirror node for a call from `from` (estimate: true), or null if it cannot simulate it.
export async function estimateGas(mirror, from, to, data, value = 0n) {
  const res = await fetch(`${mirror}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ from, to, data, value: Number(value), estimate: true, block: "latest" }),
  });
  if (!res.ok) return null;
  const { result } = await res.json();
  return result ? Number(BigInt(result)) : null;
}

// Tinybars per unit of gas for contract calls, from the network's current fee schedule.
export async function gasPriceTinybar(mirror) {
  const f = await (await fetch(`${mirror}/api/v1/network/fees`)).json();
  const g = f.fees?.find((x) => x.transaction_type === "ContractCall")?.gas;
  if (!g) throw new Error("no ContractCall gas price on the mirror node");
  return g;
}
