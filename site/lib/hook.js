// MoradoFeeHook on Sepolia, read live: the fee every swap pays now, and every change with the HCS forecast
// it followed (FeeUpdated events).
import { parseAbi, parseAbiItem } from "viem";
import { client } from "./sepolia";
import dep from "../../data/sepolia.json";

export const HOOK = dep.hook;
const INITIAL_FEE = 3000; // the constructor argument at deploy (docs/DEPLOYMENTS.md, contract verification)
const abi = parseAbi(["function fee() view returns (uint24)", "function lastUpdate() view returns (uint64)", "function lastHcsSequence() view returns (uint64)"]);
const FeeUpdated = parseAbiItem("event FeeUpdated(uint24 fee, uint64 indexed hcsSequence)");

export const feePct = (f) => `${(f / 10_000).toFixed(2)}%`; // hundredths of a bip

export async function hook() {
  try {
    const at = { address: HOOK.address, abi };
    const [fee, lastUpdate, lastHcsSequence, logs] = await Promise.all([
      client.readContract({ ...at, functionName: "fee" }),
      client.readContract({ ...at, functionName: "lastUpdate" }),
      client.readContract({ ...at, functionName: "lastHcsSequence" }),
      client.getLogs({ address: HOOK.address, event: FeeUpdated, fromBlock: BigInt(HOOK.deployBlock), toBlock: "latest" }),
    ]);
    const blocks = await Promise.all([...new Set(logs.map((l) => l.blockNumber))].map((n) => client.getBlock({ blockNumber: n })));
    const time = Object.fromEntries(blocks.map((b) => [String(b.number), Number(b.timestamp)]));
    // Oldest first, each with the fee before it, then newest first for display.
    const updates = logs
      .map((l) => ({ fee: Number(l.args.fee), hcsSeq: Number(l.args.hcsSequence), tx: l.transactionHash, block: Number(l.blockNumber), time: time[String(l.blockNumber)] }))
      .map((u, i, all) => ({ ...u, prevFee: i ? all[i - 1].fee : INITIAL_FEE }))
      .reverse();
    return { ok: true, fee: Number(fee), lastUpdate: Number(lastUpdate), lastHcsSequence: Number(lastHcsSequence), updates, minFee: HOOK.minFee, maxFee: HOOK.maxFee };
  } catch (e) {
    return { ok: false, error: String(e.shortMessage ?? e.message ?? e) };
  }
}
