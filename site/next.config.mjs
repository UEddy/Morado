import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

// The site imports the repo's own ledger code (one reader of the HCS record for jobs and site).
export default {
  turbopack: { root: repo },
  outputFileTracingRoot: repo,
  // The Hedera SDK talks gRPC through @grpc/grpc-js; load it from node_modules at run time, unbundled.
  serverExternalPackages: ["@hiero-ledger/sdk"],
};
