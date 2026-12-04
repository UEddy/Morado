// One Sepolia client for the ENS fleet and the fee hook. Any public RPC works; SEPOLIA_RPC_URL overrides it.
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { addEnsContracts } from "@ensdomains/ensjs";

export const RPC = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
export const client = createPublicClient({ chain: addEnsContracts(sepolia), transport: http(RPC, { batch: true, timeout: 15_000 }) });
export const etherscan = (kind, v) => `https://sepolia.etherscan.io/${kind}/${v}`;
