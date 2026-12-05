import crowd from "../crowd.json";
import { latest, TOPIC_ID } from "../../lib/record";
import { HOOK } from "../../lib/hook";

export const revalidate = 300;
export const metadata = { title: "How it's made, Morado" };

// One slide, 16:9, built from the same tokens as the product. Every number is read from stored data or the mirror node.
const fmt = (n) => n.toLocaleString("en-US");

export default async function Made() {
  const record = await latest();
  const m = crowd.markets;
  const personas = m.eth.personas.length + m.hbar.personas.length;
  const sealed = record.ok ? record.markets.eth.forecastCount + record.markets.hbar.forecastCount : null;
  const last = record.ok ? [record.markets.eth.forecast, record.markets.hbar.forecast].filter(Boolean).sort((a, b) => Number(b.seq) - Number(a.seq))[0] : null;

  const steps = [
    {
      k: "Collect",
      h: "Real swaps",
      p: `${m.eth.summary.days} days from two live pools.`,
      facts: [
        ["Uniswap v3 ETH/USDC", fmt(m.eth.summary.swaps)],
        ["SaucerSwap V2 HBAR/USDC", fmt(m.hbar.summary.swaps)],
      ],
      stack: "The Graph, Hedera mirror node",
    },
    {
      k: "Group",
      h: "Traders into personas",
      p: "k-means on how each wallet actually trades.",
      facts: [
        ["Wallets", fmt(m.eth.summary.wallets + m.hbar.summary.wallets)],
        ["Personas", String(personas)],
      ],
      stack: "ENS names under morado.eth",
    },
    {
      k: "Ask",
      h: "Every persona answers",
      p: "Buy, sell or hold, with a reason, every 6 hours.",
      facts: [
        ["Signed by its own account", String(personas)],
        ["Model calls a day, at most", "18"],
      ],
      stack: "Gemini, Hedera accounts",
    },
    {
      k: "Seal",
      h: "Before the window opens",
      p: "Answers first, then the forecast with their hash.",
      facts: [
        ["Forecasts sealed", sealed === null ? "unavailable" : String(sealed)],
        ["Latest", last ? `#${last.seq}` : "unavailable"],
      ],
      stack: `Hedera Consensus Service ${TOPIC_ID}`,
      sealed: true,
    },
    {
      k: "Score and use",
      h: "Checked, then acted on",
      p: "Scored after the window against persistence and momentum.",
      facts: [
        ["Agent buys the forecast", "x402"],
        ["Pool fee", `${HOOK.minFee / 1e4}% to ${HOOK.maxFee / 1e4}%`],
      ],
      stack: "Agent Kit on SaucerSwap, Uniswap v4 hook",
    },
  ];

  return (
    <main className="made-stage">
      <section className="made" aria-label="How Morado is made">
        <div className="made-top">
          <span className="kicker">How it&apos;s made</span>
          <a href="/" className="mark" aria-label="Morado home">
            <img className="logo-dark" src="/logo.svg" alt="Morado" width={92} height={28} />
            <img className="logo-light" src="/logo-light.svg" alt="" aria-hidden="true" width={92} height={28} />
          </a>
        </div>
        <h1 className="made-h">
          Real traders in.
          <br />
          Sealed forecasts out.
        </h1>

        <ol className="made-steps">
          {steps.map((s, i) => (
            <li key={s.k} className={s.sealed ? "is-sealed" : undefined}>
              <span className="made-pt" aria-hidden="true" />
              <span className="made-k">
                <span className="num">{i + 1}</span> {s.k}
              </span>
              <h2 className="made-h3">{s.h}</h2>
              <p>{s.p}</p>
              <dl>
                {s.facts.map(([a, b]) => (
                  <div key={a}>
                    <dt>{a}</dt>
                    <dd className="num">{b}</dd>
                  </div>
                ))}
              </dl>
              <span className="made-stack">{s.stack}</span>
            </li>
          ))}
        </ol>

        <div className="made-foot">
          <span>Next.js on Vercel, GitHub Actions every 6 hours, Foundry tests</span>
          <a className="num" href="/">
            trymorado.vercel.app
          </a>
        </div>
      </section>
    </main>
  );
}
