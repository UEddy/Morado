import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

// The site imports the repo's own ledger code (one reader of the HCS record for jobs and site).
export default {
  turbopack: { root: repo },
  outputFileTracingRoot: repo,
};
