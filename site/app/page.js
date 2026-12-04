import crowd from "./crowd.json";
import ThemeToggle from "../components/ThemeToggle";
import Hero from "../components/Hero";
import { latest, hashscanTopic, TOPIC_ID } from "../lib/record";
import { ethHourly } from "../lib/prices";
import { family } from "../lib/sky";
import { BAND, DIRECTION, duration, hhmm, hhmmss, nextRun, windowText } from "../lib/format";

export const revalidate = 60;

const fmt = (n) => n.toLocaleString("en-US");

function forecastView(rec, now) {
  const f = rec?.forecast;
  if (!f) return { state: "none", nextRun: hhmm(nextRun(now)) };
  const sealed = Number(String(f.consensusTimestamp).split(".")[0]);
  return {
    state: f.end <= now ? "stale" : "live",
    window: windowText(f),
    direction: f.direction,
    directionText: DIRECTION[f.direction],
    bandText: BAND[f.band],
    seq: f.seq,
    link: hashscanTopic(f.seq),
    sealedAt: hhmmss(sealed),
    lead: duration(f.start - sealed),
    nextRun: hhmm(nextRun(now)),
  };
}

export default async function Home() {
  const now = Date.now() / 1000;
  const [record, prices] = await Promise.all([latest(), ethHourly()]);
  const markets = crowd.markets;
  const answers = {}, forecasts = {};
  for (const m of Object.keys(markets)) {
    const r = record.ok ? record.markets[m] : null;
    answers[m] = r?.answers ? Object.fromEntries(r.answers.answers.map(([id, action, intensity, reason]) => [id, { action, intensity, reason }])) : null;
    forecasts[m] = forecastView(r, now);
  }
  const eth = markets.eth, hbar = markets.hbar;
  const bots = hbar.personas.find((p) => p.label === "automated-traders");
  const groups = eth.personas.length + hbar.personas.length;

  return (
    <main>
      <div className="wrap">
        <header className="bar">
          <a href="/" className="mark" aria-label="Morado home">
            <img className="logo-dark" src="/logo.svg" alt="Morado" width={92} height={28} />
            <img className="logo-light" src="/logo-light.svg" alt="" aria-hidden="true" width={92} height={28} />
          </a>
          <nav className="nav">
            <a href="#problem">Why</a>
            <a href="/record">Record</a>
            <a href="/personas">Personas</a>
            <a href="/how">How</a>
          </nav>
          <span className={`live${record.ok ? " ok" : ""}`}>
            <span className="dot" />
            {record.ok ? (
              <>
                <span className="live-label">Hedera topic </span>
                <span className="num">{TOPIC_ID}</span>
              </>
            ) : (
              "Mirror node did not answer"
            )}
          </span>
          <ThemeToggle />
        </header>

        <section className="hero">
          <p className="kicker-line">Every trading agent reads the same chart. None of them can ask who is on the other side.</p>
          <h1 className="lede">Ask the crowd before the market moves.</h1>
          <p className="sub">
            Morado turns <span className="num">{fmt(eth.summary.wallets + hbar.summary.wallets)}</span> real wallets from two pools into{" "}
            <span className="num">{groups}</span> trader groups, asks them about the next <span className="num">6</span> hours, and seals the answer on Hedera before the
            window opens.
          </p>
          <div className="actions">
            <a className="btn-primary" href="/ask">
              Ask the twin
            </a>
            <a className="btn-link" href="/record">
              See the record
            </a>
          </div>
        </section>
      </div>

      <div className="wrap wrap-wide">
        <Hero markets={markets} answers={answers} forecasts={forecasts} prices={prices} />
        {!record.ok && <p className="state">The Hedera mirror node did not answer, so no answers are shown rather than old ones.</p>}
      </div>

      <div className="wrap">
        <section className="block problem" id="problem">
          <svg className="bass" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" y1="60" x2="610" y2="60" />
            <line x1="640" y1="60" x2="740" y2="60" />
            <line x1="770" y1="60" x2="820" y2="60" />
            <line x1="850" y1="60" x2="872" y2="60" />
            <circle cx="900" cy="60" r="4" />
            <circle cx="928" cy="60" r="3" />
            <circle cx="952" cy="60" r="2.5" />
            <circle cx="974" cy="60" r="2" />
            <circle cx="994" cy="60" r="1.5" />
          </svg>
          <h2 className="h2">
            One line hides <span className="num">{fmt(eth.summary.wallets)}</span> traders.
          </h2>
          <div className="problem-cols">
            <p>
              In <span className="num">{eth.summary.days}</span> days, <span className="num">{fmt(eth.summary.swaps)}</span> swaps moved ETH/USDC on Uniswap. A chart folds
              them into one price, and every agent reading it sees the same thing.
            </p>
            <p>
              It cannot show that <span className="num">{eth.personas.filter((p) => family(p) === "dip").length}</span> groups buy after a <span className="num">1%</span>{" "}
              drop, or that <span className="num">{bots.wallets}</span> automated wallets make <span className="num">{(bots.volumeShare * 100).toFixed(1)}%</span> of HBAR volume on
              SaucerSwap. Morado asks those traders directly.
            </p>
          </div>
        </section>

        <footer>
          <span>Not financial advice. Forecasts can be wrong, and the record shows when.</span>
          <span className="foot-links">
            <a href={hashscanTopic()}>HCS topic</a>
            <a href="https://github.com/UEddy/Morado">GitHub</a>
          </span>
        </footer>
      </div>
    </main>
  );
}
