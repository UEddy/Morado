# Security

Morado holds no user funds and asks no one to connect a wallet. This file lists every key, what it can do, and the worst case if it leaks.

## Keys

| Key | Where it lives | What it can do | Worst case if leaked |
|---|---|---|---|
| Owner (`0x4Bad19d2FaE49b2af516D060A2de704FbE94F727`) | Only on my own machine. Never in the repository, CI or any cloud service | Owns morado.eth on Sepolia, created the ENS names and static records, deployed the hook | Someone rewrites Morado's Sepolia ENS records. No mainnet value |
| Forecaster (`0x3E728958856aA41C01B4fac483a5253a6673ed52`) | GitHub Actions secret `FORECASTER_PRIVATE_KEY` | Call `setFee` on the hook, within 0.05% to 1.00% and at most once an hour; set the `latest-forecast` text record on the two market names | A wrong fee within the bounds on a Sepolia test pool; a wrong `latest-forecast` record. It cannot touch any other record (`node scripts/m6/ens-permissions.mjs`) |
| Agent (`0.0.11724667`) | GitHub Actions secret `HEDERA_AGENT_PRIVATE_KEY` | Submit to the forecast topics (the first topic's only submit key, one of 33 on the second), trade its own testnet balance, and pay the forecast feed at most 0.15 HBAR a window | Its testnet balance (about 870 testnet HBAR and 84 test USDC) and false messages on the topic, which would be signed by the same key and visible as such |
| Persona accounts (32, listed in [`data/persona-accounts.json`](data/persona-accounts.json)) | Derived from one seed, the GitHub Actions secret `PERSONA_SEED` ([`lib/persona-keys.mjs`](lib/persona-keys.mjs)); the derived keys exist only in memory during a run | Each submits its own persona's answer to the forecast topic (one of the 33 keys that may submit there) and spends its own 2 testnet HBAR | False answer messages on the forecast topic, signed by that persona's key and visible as such, until its few testnet HBAR run out. They cannot write forecasts that the site reads as the agent's, trade, or touch any other key |
| Ask (`ASK_HEDERA_ACCOUNT_ID`) | Vercel environment variable `ASK_HEDERA_PRIVATE_KEY`, and the GitHub Actions secret of the same name for sealing presets. Made on my own machine (`scripts/ask/new-key.mjs`) | Submit to the Ask topic (its only submit key) and spend its own small testnet balance, which also receives the paid feed's HBAR | False messages on the Ask topic, signed by the same key and visible as such, until its few testnet HBAR run out. It cannot touch the forecast topic, the agent or any other key |
| Funder (`0.0.11741728`, a spare testnet wallet) | GitHub Actions secret `FUNDER_PRIVATE_KEY`, used once by `fund.yml` | Hold and send its own testnet HBAR and test USDC | Its leftover testnet balance. It has no role in Morado after funding the agent once, and the secret can be deleted |
| The Graph, Gemini | GitHub Actions and Vercel environment variables | Read swap data; call the model | Quota used up. Ask the twin uses a separate Gemini project and key (`GEMINI_ASK_API_KEY`), so public visitors cannot spend the forecast quota |

Secrets come only from environment variables. None is printed or logged; GitHub masks them in Actions logs. `.env.example` lists names only. On Dec 4 I scanned the full git history (every blob, including deleted files, and every commit message) and all 70 Actions logs for the exact values of every secret and for common key formats. Nothing was found.

## Limits in code

- **Agent** ([`agent/rule.mjs`](agent/rule.mjs), enforced again as Hedera Agent Kit policies in [`agent/kit.mjs`](agent/kit.mjs)): 10% to at most 25% of a balance per trade, sized by calibrated confidence, 6 trades a day, 1% slippage from the quote, and no trade whose expected fee is above 2% of its size. It keeps 5 HBAR for fees, and holds when the forecast's training-calibrated confidence is below the base rate ([`lib/confidence.mjs`](lib/confidence.mjs)); the hook keeps its fee in the same case.
- **Paid feed** ([`agent/x402.mjs`](agent/x402.mjs), [`ledger/x402-config.mjs`](ledger/x402-config.mjs)): the agent pays only the configured payee, in HBAR on Hedera testnet, at most 0.15 HBAR a window, enforced as Agent Kit policies and again in the x402 client's spend controls. The feed's answer is used only when it matches the sealed HCS message; a failed payment or a mismatch never blocks the decision, which then comes from HCS.
- **Hook** ([`contracts/src/MoradoFeeHook.sol`](contracts/src/MoradoFeeHook.sol)): only the updater sets the fee; bounds are immutable; one change an hour; beforeSwap is the only hook permission. The updater is a single key, which is acceptable for a seeded test pool and would need a multisig or an onchain oracle before holding real liquidity.
- **Model calls** ([`lib/gemini.mjs`](lib/gemini.mjs)): each request is counted before it is sent and refused past 18 a day per model.
- **Ask the twin** ([`site/app/api/ask/route.js`](site/app/api/ask/route.js)): fixed model, scenarios capped at 240 characters, 3 new questions per visitor an hour, 6 an hour and 18 a Pacific day per server instance, answers cached, and any model error shows a "resting" state. Seals ([`site/lib/ask-seal.js`](site/lib/ask-seal.js)): at most 18 a Pacific day, counted on the Ask topic itself, and none when the account holds under 1 HBAR; the answer is shown either way.

## What is public by design

The HCS topics, every forecast and score, every Ask question and answer, the agent's decisions and trades, the hook and its fee, and the ENS records. Morado's claim is that the record is public and cannot be edited.

## Reporting

Please open a GitHub issue, or a private security advisory on this repository for anything sensitive.
