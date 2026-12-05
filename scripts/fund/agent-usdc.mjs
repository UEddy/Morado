// One-off funding of the agent with test USDC, run in GitHub Actions (fund.yml) from a spare testnet wallet whose
// key is the FUNDER_PRIVATE_KEY secret. It swaps some of that wallet's testnet HBAR for test USDC on SaucerSwap V2
// testnet, then sends the USDC to the agent as a plain transfer. The agent records it on its next decision as a
// deposit (funding, not profit; lib/agent-pnl.mjs). The key is never printed.
// Usage: node scripts/fund/agent-usdc.mjs [targetUsdc=75] [--dry-run]
import { AccountId, Client, ContractExecuteTransaction, ContractId, Hbar, HbarUnit, PrivateKey, TokenAssociateTransaction, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import { encodeFunctionData } from "viem";
import { SAUCER, idToAddress, path, quoteExactInput, routerAbi } from "../lib/saucerswap.mjs";
import { minOut } from "../../agent/rule.mjs";

const MIRROR = "https://testnet.mirrornode.hedera.com";
const AGENT = "0.0.11724667";
const s = SAUCER.testnet;
const target = BigInt(Math.round(Number(process.argv.find((a) => /^\d+(\.\d+)?$/.test(a)) ?? 75) * 1e6));
const dryRun = process.argv.includes("--dry-run");
const get = async (u) => (await fetch(`${MIRROR}${u}`)).json();

// The key's type and account, found from its public key on the mirror node.
const raw = process.env.FUNDER_PRIVATE_KEY?.trim();
if (!raw) throw new Error("FUNDER_PRIVATE_KEY must be set");
let key, account;
for (const parse of [PrivateKey.fromStringECDSA, PrivateKey.fromStringED25519, PrivateKey.fromStringDer]) {
  try {
    const k = parse(raw);
    const r = await get(`/api/v1/accounts?account.publickey=${k.publicKey.toStringRaw()}&limit=1`);
    if (r.accounts?.[0]) [key, account] = [k, r.accounts[0]];
  } catch {}
  if (account) break;
}
if (!account) throw new Error("no testnet account found for FUNDER_PRIVATE_KEY");
const id = account.account;
const hbarBal = BigInt(account.balance.balance);
console.log(`funder ${id}: ${Number(hbarBal) / 1e8} testnet HBAR`);

const client = Client.forTestnet().setOperator(AccountId.fromString(id), key);
try {
  const tokens = await get(`/api/v1/accounts/${id}/tokens?token.id=${s.usdc}`);
  const have = BigInt(tokens.tokens?.[0]?.balance ?? 0);
  if (!tokens.tokens?.length) {
    console.log(`associating ${id} with test USDC ${s.usdc}`);
    if (!dryRun) await (await new TokenAssociateTransaction().setAccountId(id).setTokenIds([TokenId.fromString(s.usdc)]).execute(client)).getReceipt(client);
  }

  // HBAR in for the USDC still needed: scale from a 1 HBAR quote, then re-quote the real amount.
  const need = target > have ? target - have : 0n;
  const p = path(s.whbar, s.fee, s.usdc);
  let received = 0n;
  if (need > 0n) {
    const perHbar = await quoteExactInput(MIRROR, s.quoterV2, p, 100_000_000n);
    let amountIn = (need * 100_000_000n * 103n) / (perHbar * 100n) + 1n;
    if (amountIn > hbarBal - 500_000_000n) throw new Error(`needs ${Number(amountIn) / 1e8} HBAR; the funder keeps 5 HBAR for fees`);
    const quoted = await quoteExactInput(MIRROR, s.quoterV2, p, amountIn);
    console.log(`swap ${Number(amountIn) / 1e8} HBAR for about ${Number(quoted) / 1e6} test USDC on SaucerSwap V2 testnet`);
    const recipient = idToAddress(id);
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);
    const data = encodeFunctionData({ abi: routerAbi, functionName: "multicall", args: [[encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [{ path: p, recipient, deadline, amountIn, amountOutMinimum: minOut(quoted) }] }), encodeFunctionData({ abi: routerAbi, functionName: "refundETH" })]] });
    if (!dryRun) {
      const r = await (await new ContractExecuteTransaction().setContractId(ContractId.fromString(s.swapRouter)).setGas(1_000_000).setPayableAmount(Hbar.from(amountIn, HbarUnit.Tinybar)).setFunctionParameters(Buffer.from(data.slice(2), "hex")).execute(client)).getReceipt(client);
      console.log(`swap: ${r.status}`);
    }
  }
  await new Promise((res) => setTimeout(res, dryRun ? 0 : 6000));
  const after = BigInt((await get(`/api/v1/accounts/${id}/tokens?token.id=${s.usdc}`)).tokens?.[0]?.balance ?? 0);
  const send = dryRun ? target : after < target ? after : target;
  console.log(`send ${Number(send) / 1e6} test USDC to the agent ${AGENT}`);
  if (dryRun) process.exit(0);
  const tx = await new TransferTransaction().addTokenTransfer(s.usdc, id, -send).addTokenTransfer(s.usdc, AGENT, send).setTransactionMemo("morado agent funding").execute(client);
  const rc = await tx.getReceipt(client);
  console.log(`transfer ${tx.transactionId.toString()}: ${rc.status}; https://hashscan.io/testnet/transaction/${tx.transactionId.toString()}`);
} finally {
  client.close();
}
