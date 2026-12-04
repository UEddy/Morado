// M0 check 6: one small HBAR -> test USDC swap on SaucerSwap V2 (Hedera testnet, D6) from the agent
// account, with the memo "morado forecast <HCS sequence number>".
// Usage: HEDERA_AGENT_ACCOUNT_ID=0.0.x HEDERA_AGENT_PRIVATE_KEY=... node scripts/m0/saucer-swap.mjs <hcsSequenceNumber> [hbar]
import {
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  HbarUnit,
  TokenAssociateTransaction,
  TokenId,
} from "@hiero-ledger/sdk";
import { encodeFunctionData, hexToBytes } from "viem";
import { clientFromEnv, mirrorUrl } from "../lib/hedera.mjs";
import { SAUCER, idToAddress, path, quoteExactInput, routerAbi } from "../lib/saucerswap.mjs";

const seq = process.argv[2];
if (!seq) throw new Error("pass the HCS sequence number of the forecast this trade follows");
const hbarIn = BigInt(process.argv[3] ?? "5");
const { client, accountId, network } = clientFromEnv("HEDERA_AGENT_ACCOUNT_ID", "HEDERA_AGENT_PRIVATE_KEY");
if (network !== "testnet") throw new Error("M0 swap runs on testnet only (D6)");
const s = SAUCER.testnet;
const mirror = mirrorUrl(network);

const assoc = await (await fetch(`${mirror}/api/v1/accounts/${accountId}/tokens?token.id=${s.usdc}`)).json();
if (!assoc.tokens?.length) {
  const tx = await new TokenAssociateTransaction()
    .setAccountId(accountId)
    .setTokenIds([TokenId.fromString(s.usdc)])
    .execute(client);
  await tx.getReceipt(client);
  console.log(`associated ${s.usdc}`);
}

// An ECDSA account must receive at its EVM alias; the long-zero address is refused (INVALID_ALIAS_KEY).
const info = await (await fetch(`${mirror}/api/v1/accounts/${accountId}`)).json();
const recipient = info.evm_address ?? idToAddress(accountId.toString());

const amountIn = hbarIn * 10n ** 8n;
const p = path(s.whbar, s.fee, s.usdc);
const quoted = await quoteExactInput(mirror, s.quoterV2, p, amountIn);
const amountOutMinimum = (quoted * 99n) / 100n; // max 1% slippage from the quote
const swap = encodeFunctionData({
  abi: routerAbi,
  functionName: "exactInput",
  args: [
    {
      path: p,
      recipient,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 300),
      amountIn,
      amountOutMinimum,
    },
  ],
});
const refund = encodeFunctionData({ abi: routerAbi, functionName: "refundETH" });
const data = encodeFunctionData({ abi: routerAbi, functionName: "multicall", args: [[swap, refund]] });

const memo = `morado forecast ${seq}`;
const tx = await new ContractExecuteTransaction()
  .setContractId(ContractId.fromString(s.swapRouter))
  // Mirror node gas estimate for this call is about 1.0M.
  .setGas(Number(process.env.SWAP_GAS ?? 1_300_000))
  .setPayableAmount(Hbar.from(amountIn, HbarUnit.Tinybar))
  .setFunctionParameters(hexToBytes(data))
  .setTransactionMemo(memo)
  .execute(client);
const receipt = await tx.getReceipt(client);
const txId = tx.transactionId.toString();
console.log(
  JSON.stringify(
    {
      status: receipt.status.toString(),
      transactionId: txId,
      memo,
      hbarIn: hbarIn.toString(),
      quotedUsdc: Number(quoted) / 1e6,
      minUsdc: Number(amountOutMinimum) / 1e6,
      hashscan: `https://hashscan.io/testnet/transaction/${txId}`,
    },
    null,
    2,
  ),
);
client.close();
