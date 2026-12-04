import crowd from "../crowd.json";
import cal from "../../../data/calibration.json";
import { Header, Footer } from "../../components/Chrome";
import { latest, TOPIC_ID, TOPICS } from "../../lib/record";
import { prompt, STRONG } from "../../../twin/core.mjs";
import { FEE_BY_BAND } from "../../../lib/fees.mjs";
import { LIMITS, SIZING } from "../../../agent/rule.mjs";
import { X402, hbar } from "../../../ledger/x402-config.mjs";
import { feePct, HOOK } from "../../lib/hook";
import { etherscan } from "../../lib/sepolia";

export const revalidate = 300;
export const metadata = { title: "How it works, Morado" };

const GH = "https://github.com/UEddy/Morado/blob/main/";
const Src = ({ path, line, children }) => (
  <a className="num src" href={`${GH}${path}${line ? `#L${line}` : ""}`} target="_blank" rel="noreferrer">
    {children ?? path}
  </a>
);

export default async function How() {
  const record = await latest();
  // The exact prompt the twin was sent for the latest HBAR window, rebuilt from the code and the context sealed on HCS.
  const a = record.ok ? record.markets.hbar.answers : null;
  const shown = a
    ? prompt({ hbar: { name: crowd.markets.hbar.name, personas: crowd.markets.hbar.personas } }, [{ key: `hbar-${a.start}`, market: "hbar", ctx: a.context }])
    : null;
  const k = Object.values(crowd.markets).map((m) => m.personas.length);
  return (
    <main>
      <div className="wrap">
        <Header here="/how" />
        <section className="page-head">
          <span className="kicker">How it works</span>
          <h1 className="h2">The whole method, with its code.</h1>
          <p className="lead-p">Every step below links to the file that does it. Nothing here is described that the code does not do.</p>
        </section>

        <section className="block first how-step">
          <span className="kicker">1. Read the crowd</span>
          <h2 className="h3">Real swaps, grouped by how wallets actually trade.</h2>
          <p>
            Swaps from Uniswap v3 ETH/USDC <span className="num">0.05%</span> (The Graph) and SaucerSwap V2 WHBAR/USDC <span className="num">0.15%</span> (Hedera mirror
            node) over the last <span className="num">60</span> days. Each wallet gets its features: trades, median size, buy share after a <span className="num">1%</span>{" "}
            hourly drop, sell share after a <span className="num">1%</span> rise, reaction time, active hours. Wallets with fewer than <span className="num">3</span> trades are
            pooled as occasional traders.
          </p>
          <p>
            The rest are clustered with k-means (fixed seed), with k chosen per market by one rule: the elbow of the inertia curve, at most one persona per{" "}
            <span className="num">10</span> active wallets. That gave <span className="num">{k[0]}</span> personas for ETH and <span className="num">{k[1]}</span> for
            HBAR. A language model wrote each persona&apos;s two-sentence description once, from its numbers.
          </p>
          <div className="srcs">
            <Src path="collector/uniswap.mjs" />
            <Src path="collector/hedera.mjs" />
            <Src path="collector/bars.mjs" />
            <Src path="personas/features.mjs" />
            <Src path="personas/cluster.mjs" />
            <Src path="personas/build.mjs" />
          </div>
        </section>

        <section className="block first how-step">
          <span className="kicker">2. Ask the twin</span>
          <h2 className="h3">One batched question, every six hours.</h2>
          <p>
            Each persona answers buy, sell or hold, an intensity from <span className="num">0</span> to <span className="num">1</span>, and a reason. Pressure is the sum
            over personas of direction times intensity times volume share; the volatility band comes from the share of volume acting with intensity{" "}
            <span className="num">{STRONG}</span> or more. Both are mapped to classes with thresholds fitted on training windows only (calibration{" "}
            <span className="num">{cal.version}</span>, <span className="num">{cal.markets.eth.twin.trainingWindows}</span> training windows per market). Forecasts run on
            gemini-3.6-flash, capped at <span className="num">18</span> calls a day.
          </p>
          <div className="srcs">
            <Src path="twin/core.mjs" />
            <Src path="twin/live.mjs" />
            <Src path="data/calibration.json" />
            <Src path="lib/gemini.mjs" />
          </div>
          {shown && (
            <details className="prompt">
              <summary>
                The prompt for the latest HBAR window, rebuilt from the code and the context sealed in HCS <span className="num">{a.seq}</span> (the live call
                asks both markets at once)
              </summary>
              <pre className="num">{shown}</pre>
            </details>
          )}
        </section>

        <section className="block first how-step">
          <span className="kicker">3. Commit before the outcome</span>
          <h2 className="h3">Sealed on Hedera, then scored.</h2>
          <p>
            The persona answers, with their reasons and the market context they saw, go to Hedera topic <span className="num">{TOPIC_ID}</span> first{TOPICS.some((t) => t.personas) ? ", each persona's own answer signed by its own Hedera account" : ""}. The forecast
            follows, carrying their SHA-256 hash, before its window opens. After the window closes and indexers have caught up, the pool&apos;s own swaps decide the
            actual direction and band, and the score goes to the same topic, with persistence and momentum scored on the same window.
          </p>
          <div className="srcs">
            <Src path="ledger/messages.mjs" />
            <Src path=".github/workflows/twin.yml" />
            <Src path="backtest/run.mjs" />
          </div>
        </section>

        <section className="block first how-step">
          <span className="kicker">4. The agent on Hedera</span>
          <h2 className="h3">Fixed limits, in code.</h2>
          <p>
            Each window it first buys the forecast it is about to act on from Morado&apos;s paid feed, <span className="num">{hbar(X402.priceTinybar)}</span> HBAR over x402,
            and checks it against the message sealed on HCS; if the payment fails or the two differ, it decides from HCS. A call whose calibrated confidence
            (training windows only) is below its training base rate is a hold.
          </p>
          <p>
            On a strong buy call with volatility not high, it buys WHBAR with its USDC; on a strong sell call it sells WHBAR; otherwise it holds. The size runs from{" "}
            <span className="num">{SIZING.floorShare * 100}%</span> to <span className="num">{LIMITS.maxShare * 100}%</span> of the balance, by how far confidence clears
            the base rate. At most <span className="num">{LIMITS.maxTradesPerDay}</span> trades a day and <span className="num">{LIMITS.maxSlippage * 100}%</span> slippage
            from the quote. It skips a trade whose expected network fee is above <span className="num">{LIMITS.maxFeeShare * 100}%</span> of its size. Swap gas is the
            mirror node&apos;s estimate plus <span className="num">20%</span>. The limits, and a cap of <span className="num">{hbar(X402.windowCapTinybar)}</span> HBAR a
            window on the feed, are Hedera Agent Kit policies. Every trade&apos;s memo names the forecast it followed, and every decision, including holds and skips,
            is written to HCS with the feed payment.
          </p>
          <div className="srcs">
            <Src path="agent/rule.mjs" />
            <Src path="agent/run.mjs" />
            <Src path="agent/kit.mjs" />
            <Src path="agent/x402.mjs" />
            <Src path="site/app/api/forecast/latest/route.js" />
            <Src path="lib/agent-pnl.mjs" />
          </div>
        </section>

        <section className="block first how-step">
          <span className="kicker">5. The Uniswap v4 hook</span>
          <h2 className="h3">beforeSwap only.</h2>
          <p>
            The pool is created with the dynamic-fee flag. beforeSwap returns the stored fee with the override flag; setFee is callable only by the updater, within{" "}
            <span className="num">{feePct(HOOK.minFee)}</span> to <span className="num">{feePct(HOOK.maxFee)}</span>, at most once an hour, and logs the HCS sequence
            number it followed. Low band <span className="num">{feePct(FEE_BY_BAND.low)}</span>, normal <span className="num">{feePct(FEE_BY_BAND.normal)}</span>, high{" "}
            <span className="num">{feePct(FEE_BY_BAND.high)}</span>. A band call whose calibrated confidence (training windows only) is below its training base
            rate leaves the fee unchanged.
          </p>
          <div className="srcs">
            <Src path="contracts/src/MoradoFeeHook.sol" line={55}>
              MoradoFeeHook.sol setFee
            </Src>
            <Src path="contracts/src/MoradoFeeHook.sol" line={67}>
              MoradoFeeHook.sol _beforeSwap
            </Src>
            <Src path="contracts/test/MoradoFeeHook.t.sol" />
            <a className="num src" href={etherscan("address", HOOK.address)} target="_blank" rel="noreferrer">
              {HOOK.address}
            </a>
          </div>
        </section>

        <section className="block first how-step">
          <span className="kicker">6. ENS names</span>
          <h2 className="h3">One resolver for markets, one for personas.</h2>
          <p>
            morado.eth on Sepolia ENSv2 holds a subregistry per market and a name per persona. Markets and personas use separate resolvers, because a text-key grant
            covers that key on every name of a resolver. The forecaster key holds a grant for one text key on the market resolver, latest-forecast, and nothing
            else; the owner key set everything else once.
          </p>
          <div className="srcs">
            <Src path="contracts/script/ens/EnsFleet.s.sol" />
            <Src path="site/lib/ens.js" />
            <Src path="scripts/m4/verify-fleet.mjs" />
          </div>
        </section>
        <Footer />
      </div>
    </main>
  );
}
