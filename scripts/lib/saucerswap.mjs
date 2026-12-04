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
