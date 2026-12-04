// The Hedera agent on Hedera Agent Kit v4 (@hashgraph/hedera-agent-kit). Tools are called directly through
// HederaAgentAPI.run(), with no language model: the decision stays the fixed rule in agent/rule.mjs.
//   - HCS decision messages go through the kit's core consensus plugin (submit_topic_message_tool).
//   - The swap is a custom plugin wrapping Morado's own SaucerSwap V2 code (router multicall, exactInput):
//     hak-saucerswap-plugin calls a V1-style swapExactTokensForTokens and needs a SaucerSwap API key, so it
//     cannot trade the V2 WHBAR/USDC 0.15% pool on testnet.
//   - The guardrails are Agent Kit policies, checked after the parameters are known and before anything is
//     signed: 25% of the balance per trade, 6 trades a day, 1% slippage, and no trade whose expected fee is
//     above 2% of its size. A blocked swap is never sent; the policy's reason is what the agent records.
import { AbstractPolicy, AgentMode, BaseTool, BaseTransactionTool, HederaAgentAPI, handleTransaction } from "@hashgraph/hedera-agent-kit";
import { coreConsensusPlugin, coreConsensusPluginToolNames } from "@hashgraph/hedera-agent-kit/plugins";
import { AccountAllowanceApproveTransaction, ContractExecuteTransaction, ContractId, Hbar, HbarUnit, TokenId } from "@hiero-ledger/sdk";
import { hexToBytes } from "viem";
import { z } from "zod";
import { LIMITS, feeCheck } from "./rule.mjs";

export const SWAP_TOOL = "morado_saucerswap_v2_swap";
export const PAY_TOOL = "morado_x402_pay_forecast_feed";
export const SUBMIT_TOOL = coreConsensusPluginToolNames.SUBMIT_TOPIC_MESSAGE_TOOL;

const swapParameters = z.object({
  action: z.enum(["buy_whbar", "sell_whbar"]),
  router: z.string().describe("SaucerSwap V2 SwapRouter contract ID"),
  data: z.string().describe("ABI-encoded router multicall (exactInput, then refundETH or unwrapWHBAR)"),
  amountIn: z.string().describe("input in its smallest unit (tinybar for HBAR, 1e-6 for USDC)"),
  tokenIn: z.enum(["HBAR", "USDC"]),
  usdcTokenId: z.string(),
  balanceIn: z.string().describe("the spendable balance of the input side, same unit"),
  quotedOut: z.string().describe("the QuoterV2 output for amountIn"),
  amountOutMinimum: z.string(),
  gasLimit: z.number().int().positive(),
  memo: z.string(),
  tradesToday: z.number().int().nonnegative(),
  tradeUsd: z.number().positive(),
  feeUsd: z.number().nonnegative(),
});

// Morado's SaucerSwap V2 swap as an Agent Kit tool. A USDC swap first approves the router for exactly amountIn.
class SaucerSwapV2SwapTool extends BaseTransactionTool {
  method = SWAP_TOOL;
  name = "Morado SaucerSwap V2 swap";
  description = "Swap HBAR and USDC on the SaucerSwap V2 WHBAR/USDC pool through the V2 router, with a memo naming the HCS forecast it follows.";
  parameters = swapParameters;

  async normalizeParams(params) {
    return swapParameters.parse(params);
  }

  async coreAction(p) {
    return new ContractExecuteTransaction()
      .setContractId(ContractId.fromString(p.router))
      .setGas(p.gasLimit)
      .setPayableAmount(Hbar.from(p.tokenIn === "HBAR" ? BigInt(p.amountIn) : 0n, HbarUnit.Tinybar))
      .setFunctionParameters(hexToBytes(p.data))
      .setTransactionMemo(p.memo);
  }

  async shouldSecondaryAction() {
    return true;
  }

  async secondaryAction(swap, client, context) {
    let allowance = null;
    if (this.pending?.tokenIn === "USDC") {
      const p = this.pending;
      const approve = new AccountAllowanceApproveTransaction().approveTokenAllowance(TokenId.fromString(p.usdcTokenId), context.accountId, ContractId.fromString(p.router).toString(), Number(p.amountIn));
      allowance = await handleTransaction(approve, client, context);
    }
    const result = await handleTransaction(swap, client, context);
    return { ...result, allowance };
  }

  async postParamsNormalizationHook(params) {
    this.pending = params.normalisedParams; // the approval in secondaryAction needs the input token and amount
    return super.postParamsNormalizationHook(params);
  }
}

export const moradoSaucerSwapPlugin = {
  name: "morado-saucerswap-v2",
  version: "1.0.0",
  description: "Morado's SaucerSwap V2 swap on Hedera testnet",
  tools: () => [new SaucerSwapV2SwapTool()],
};

// Pays Morado's paid forecast feed (x402, HBAR, Hedera testnet) as an Agent Kit tool. The kit's policies see the
// feed's own quote (amount, asset, payee) and what the agent already spent this window before anything is signed.
const payParameters = z.object({
  url: z.string(),
  amountTinybar: z.string().describe("the feed's quoted price, tinybar"),
  asset: z.string().describe("the quoted asset, 0.0.0 for HBAR"),
  payTo: z.string().describe("the quoted payee account"),
  expectedPayTo: z.string(),
  spentWindowTinybar: z.string().describe("what the agent already paid the feed since this window opened"),
  windowCapTinybar: z.string(),
});

class X402PayTool extends BaseTool {
  method = PAY_TOOL;
  name = "Pay the Morado forecast feed";
  description = "Pay the x402 paywall of Morado's latest-forecast feed in HBAR on Hedera testnet and return the feed's answer and the payment transaction ID.";
  parameters = payParameters;

  constructor(pay, dryRun) {
    super();
    this.pay = pay;
    this.dryRun = dryRun;
  }

  async normalizeParams(params) {
    return payParameters.parse(params);
  }

  async shouldSecondaryAction() {
    return false; // the payment is the whole action
  }

  async coreAction(p) {
    if (this.dryRun) return { raw: { status: "SUCCESS", dryRun: true, amountTinybar: p.amountTinybar }, humanMessage: "dry run: the feed was not paid" };
    const r = await this.pay(p);
    return { raw: { status: "SUCCESS", transactionId: r.tx, amountTinybar: p.amountTinybar, data: r.data }, humanMessage: `paid the feed ${p.amountTinybar} tinybar` };
  }
}

export const moradoX402Plugin = (pay, dryRun) => ({
  name: "morado-x402-feed",
  version: "1.0.0",
  description: "Pays Morado's x402 forecast feed on Hedera testnet",
  tools: () => [new X402PayTool(pay, dryRun)],
});

// A policy that records why it blocked, so the agent can write that reason to HCS.
class Guardrail extends AbstractPolicy {
  relevantTools = [SWAP_TOOL];
  reason = null;
  constructor(name, check, tools = [SWAP_TOOL]) {
    super();
    this.relevantTools = tools;
    this.name = name;
    this.description = name;
    this.check = check;
  }
  shouldBlockPostParamsNormalization({ normalisedParams }) {
    this.reason = this.check(normalisedParams);
    if (this.reason) this.description = this.reason;
    return Boolean(this.reason);
  }
}

export function guardrails(limits = LIMITS) {
  const bps = (x) => BigInt(Math.round(x * 10000));
  return [
    new Guardrail("Max share per trade", (p) =>
      BigInt(p.amountIn) * 10000n > BigInt(p.balanceIn) * bps(limits.maxShare) ? `trade of ${p.amountIn} is above ${limits.maxShare * 100}% of the balance ${p.balanceIn}` : null,
    ),
    new Guardrail("Max trades per day", (p) => (p.tradesToday >= limits.maxTradesPerDay ? `daily limit of ${limits.maxTradesPerDay} trades reached` : null)),
    new Guardrail("Max slippage", (p) =>
      BigInt(p.amountOutMinimum) * 10000n < BigInt(p.quotedOut) * (10000n - bps(limits.maxSlippage)) ? `minimum output ${p.amountOutMinimum} allows more than ${limits.maxSlippage * 100}% slippage from the quote ${p.quotedOut}` : null,
    ),
    // The rule's own fee check, so the HCS record reads exactly as before the kit.
    new Guardrail("Max fee share", (p) => {
      const r = feeCheck({ action: p.action }, { tradeUsd: p.tradeUsd, feeUsd: p.feeUsd }, limits);
      return r.action === "skip" ? r.reason : null;
    }),
  ];
}

// Spend guardrails for the paid feed: only the configured payee and HBAR, and a per-window cap counting what the
// agent already paid since the window opened (read from the mirror node by the caller).
export function feeGuardrails() {
  return [
    new Guardrail("x402 payee and asset", (p) => (p.payTo !== p.expectedPayTo || p.asset !== "0.0.0" ? `the feed quoted ${p.amountTinybar} of ${p.asset} to ${p.payTo}, not HBAR to ${p.expectedPayTo}` : null), [PAY_TOOL]),
    new Guardrail(
      "Max x402 spend per window",
      (p) => (BigInt(p.spentWindowTinybar) + BigInt(p.amountTinybar) > BigInt(p.windowCapTinybar) ? `paying ${p.amountTinybar} tinybar would take this window's feed spend past the ${p.windowCapTinybar} tinybar cap (already ${p.spentWindowTinybar})` : null),
      [PAY_TOOL],
    ),
  ];
}

// The agent: the consensus plugin plus the swap plugin, under the guardrails. dryRun builds and checks
// everything but returns transaction bytes instead of executing (AgentMode.RETURN_BYTES).
export function agentKit(client, accountId, { dryRun = false, limits = LIMITS, pay = null } = {}) {
  const policies = [...guardrails(limits), ...feeGuardrails()];
  const context = { accountId, mode: dryRun ? AgentMode.RETURN_BYTES : AgentMode.AUTONOMOUS, hooks: policies };
  const tools = [...coreConsensusPlugin.tools(context), ...moradoSaucerSwapPlugin.tools(context), ...(pay ? moradoX402Plugin(pay, dryRun).tools(context) : [])];
  const api = new HederaAgentAPI(client, context, tools);
  const call = async (method, args) => JSON.parse(await api.run(method, args));
  return {
    api,
    policies,
    // Returns { blocked: reason } when a guardrail stops the swap, else the kit's result.
    async swap(args) {
      for (const p of policies) p.reason = null;
      const out = await call(SWAP_TOOL, args);
      const hit = policies.find((p) => p.reason);
      if (hit) return { blocked: hit.reason, policy: hit.name };
      if (out?.raw?.status === "ERROR") throw new Error(out.humanMessage ?? out.raw.error);
      return out;
    },
    // Pays the feed under the spend policies. Returns { blocked, policy } when one stops it, else { tx, data }.
    async payFeed(args) {
      for (const p of policies) p.reason = null;
      const out = await call(PAY_TOOL, args);
      const hit = policies.find((p) => p.reason);
      if (hit) return { blocked: hit.reason, policy: hit.name };
      if (out?.raw?.status === "ERROR") throw new Error(out.humanMessage ?? out.raw.error);
      return { tx: out.raw.transactionId, data: out.raw.data, dryRun: out.raw.dryRun === true };
    },
    async submit(topicId, message) {
      const out = await call(SUBMIT_TOOL, { topicId, message });
      if (out?.raw?.status === "ERROR") throw new Error(out.humanMessage ?? out.raw.error);
      return out;
    },
  };
}
