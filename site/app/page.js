import crowd from "./crowd.json";
import { Header, Footer } from "../components/Chrome";
import Hero from "../components/Hero";
import { latest, full, hashscanMessage, key } from "../lib/record";
import { fleet } from "../lib/ens";
import { hook } from "../lib/hook";
import { hbarUsd } from "../lib/hbar";
import { agentBook } from "../../lib/agent-pnl.mjs";
import results from "../../data/backtest/results.json";
import { CrowdStrip, split } from "../components/Crowd";
import { ForecastCall } from "../components/Forecast";
import { LiveTable, BacktestTable } from "../components/Results";
import { AgentPanel, HookPanel } from "../components/Powers";
import { EnsTree } from "../components/Ens";
import { Faq } from "../components/Faq";
import { BotsStat } from "../components/BotsStat";
import { ethHourly } from "../lib/prices";
import { family } from "../lib/sky";
import { BAND, DIRECTION, duration, hhmm, hhmmss, nextWindow, pct, windowText } from "../lib/format";

export const revalidate = 60;

const fmt = (n) => n.toLocaleString("en-US");

function forecastView(rec, now) {
  const f = rec?.forecast;
  if (!f) return { state: "none", nextRun: hhmm(nextWindow(now)) };
  const sealed = Number(String(f.consensusTimestamp).split(".")[0]);
  return {
    state: f.end <= now ? "stale" : "live",
    window: windowText(f),
    direction: f.direction,
    directionText: DIRECTION[f.direction],
    bandText: BAND[f.band],
    seq: f.seq,
    link: hashscanMessage(f.consensusTimestamp, f.topic),
    sealedAt: hhmmss(sealed),
    lead: duration(f.start - sealed),
    nextRun: hhmm(nextWindow(now)),
  };
}

export default async function Home() {
  const now = Date.now() / 1000;
  const [record, prices, rec, ens, hk, price] = await Promise.all([latest(), ethHourly(), full(), fleet(), hook(), hbarUsd()]);
  const book = rec.ok && price ? agentBook(rec.agent, price) : null;
  const scoreBySeq = new Map(rec.ok ? rec.forecasts.filter((f) => f.score).map((f) => [key(f.topic, f.seq), f.score]) : []);
  const firstOpen = rec.ok ? rec.forecasts.filter((f) => !f.score).map((f) => f.end).sort()[0] : null;
  const firstScoreAt = firstOpen ? hhmm(firstOpen + 35 * 60) : hhmm(nextWindow(now));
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
        <Header recordOk={record.ok} />

      </div>
      <div className="wrap wrap-wide hero-grid">
        <section className="hero">
          <p className="kicker-line">Trading bots look at the exact same chart, yet not a single one knows who’s taking the other side of the trade.</p>
          <h1 className="lede">Ask the crowd before the market moves.</h1>
          <BotsStat bots={bots} wallets={hbar.summary.wallets} days={hbar.summary.days} />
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
        <div className="hero-sky">
          <Hero markets={markets} answers={answers} forecasts={forecasts} prices={prices} />
          {!record.ok && <p className="state">The Hedera mirror node did not answer, so no answers are shown rather than old ones.</p>}
        </div>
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
            <div>
              <span className="kicker">Before</span>
              <p>
                Trading bots read the same chart and get blindsided by the crowd. On SaucerSwap, <span className="num">{bots.wallets}</span> bots make{" "}
                <span className="num">{Math.round(bots.volumeShare * 100)}%</span> of HBAR volume, and no chart says what they will do next.
              </p>
            </div>
            <div>
              <span className="kicker">The shift</span>
              <p>
                Morado clones the crowd from <span className="num">{fmt(eth.summary.wallets + hbar.summary.wallets)}</span> real wallets, asks it what happens next, and seals
                the answer on Hedera before the market moves.
              </p>
            </div>
            <div>
              <span className="kicker">After</span>
              <p>
                The agent trades or refuses with a reason. The pool changes its fee only on calls the twin has proven on training data. The public record is scored against baselines.
              </p>
            </div>
          </div>
        </section>

        <section className="block how" id="how">
          <span className="kicker">How it works</span>
          <h2 className="h2">Three steps, every six hours.</h2>
          <ol className="steps">
            <li>
              <svg viewBox="0 0 160 90" aria-hidden="true" className="glyph">
                <line x1="30" y1="30" x2="62" y2="22" />
                <line x1="62" y1="22" x2="80" y2="46" />
                <line x1="104" y1="58" x2="132" y2="40" />
                <circle cx="30" cy="30" r="5" />
                <circle cx="62" cy="22" r="8" />
                <circle cx="80" cy="46" r="4" />
                <circle cx="104" cy="58" r="11" />
                <circle cx="132" cy="40" r="5" />
                <line className="hz" x1="0" y1="84" x2="160" y2="84" />
              </svg>
              <h3>Read the crowd</h3>
              <p>
                Real swaps from two mainnet pools: <span className="num">{fmt(eth.summary.swaps + hbar.summary.swaps)}</span> trades by{" "}
                <span className="num">{fmt(eth.summary.wallets + hbar.summary.wallets)}</span> wallets in <span className="num">{eth.summary.days}</span> days, grouped by how
                they actually trade into <span className="num">{groups}</span> personas.
              </p>
            </li>
            <li>
              <svg viewBox="0 0 160 90" aria-hidden="true" className="glyph">
                <line x1="30" y1="30" x2="62" y2="22" />
                <line x1="104" y1="58" x2="132" y2="40" />
                <circle className="buy-halo" cx="62" cy="22" r="15" />
                <circle className="buy" cx="62" cy="22" r="8" />
                <circle cx="30" cy="30" r="5" className="sell" />
                <circle cx="80" cy="46" r="4" className="hold" />
                <circle className="buy" cx="104" cy="58" r="11" />
                <circle cx="132" cy="40" r="5" className="sell" />
                <line className="hz" x1="0" y1="84" x2="160" y2="84" />
              </svg>
              <h3>Ask the twin</h3>
              <p>
                Each persona sees the latest market and answers buy, sell or hold, with how hard and why. Weighted by real volume, the answers become a call on the
                next <span className="num">6</span> hours: pressure and volatility.
              </p>
            </li>
            <li>
              <svg viewBox="0 0 160 90" aria-hidden="true" className="glyph">
                <line className="hz" x1="100" y1="6" x2="100" y2="84" />
                <circle cx="40" cy="44" r="5" className="hold" />
                <circle cx="66" cy="34" r="7" className="hold" />
                <circle className="buy" cx="128" cy="40" r="8" />
                <line className="hz" x1="0" y1="84" x2="160" y2="84" />
              </svg>
              <h3>Commit before the outcome</h3>
              <p>
                The call is written to a Hedera Consensus Service topic before its window opens, then scored against what the pool actually did. Nobody, Morado
                included, can edit the record.
              </p>
            </li>
          </ol>
        </section>

        <section className="block" id="sky">
          <span className="kicker">The live sky</span>
          <h2 className="h2">Both crowds, answering now.</h2>
          {!record.ok && <p className="state">The Hedera mirror node did not answer, so no answers are shown rather than old ones.</p>}
          <div className="markets">
            {Object.entries(markets).map(([k, m]) => {
              const people = m.personas.map((p) => ({ id: p.id, label: p.label, share: p.volumeShare }));
              const sp = split(people, answers[k]);
              return (
                <div className="mkt" key={k}>
                  <div className="mkt-head">
                    <h3 className="h3">{m.name}</h3>
                    <a className="btn-link" href={`/market/${k}`}>
                      Open the market
                    </a>
                  </div>
                  <CrowdStrip personas={people} answers={answers[k]} label={`${m.name}: ${m.personas.length} personas sized by volume, lit by their latest answer`} />
                  {sp && (
                    <p className="split">
                      <span className="act buy">
                        <span className="num">{pct(sp.buy, 0)}</span> of volume buying
                      </span>
                      <span>
                        <span className="num">{pct(sp.sell, 0)}</span> selling
                      </span>
                      <span className="muted">
                        <span className="num">{pct(sp.hold, 0)}</span> holding
                      </span>
                    </p>
                  )}
                  <ForecastCall forecast={record.ok ? record.markets[k].forecast : null} now={now} nextRun={nextWindow(now)} />
                </div>
              );
            })}
          </div>
        </section>

        <section className="block" id="record">
          <span className="kicker">The record</span>
          <h2 className="h2">Every call, scored in public.</h2>
          <p className="lead-p">
            Each forecast is scored after its window closes against the pool&apos;s own swaps, next to two simple baselines on the same window: persistence (the next 6
            hours look like the last 6) and momentum (pressure follows the last return). Three classes each, so chance is about <span className="num">33%</span>.
          </p>
          <div className="tables">
            {rec.ok ? (
              Object.entries(markets).map(([k, m]) => <LiveTable key={k} name={m.name} t={rec.tally[k]} firstScoreAt={firstScoreAt} />)
            ) : (
              <p className="state">The Hedera mirror node did not answer, so the live record is not shown rather than shown stale.</p>
            )}
            {Object.values(results.markets).map((m) => (
              <BacktestTable key={m.name} m={m} />
            ))}
          </div>
          <a className="btn-link" href="/record">
            The full record
          </a>
        </section>

        <section className="block" id="powers">
          <span className="kicker">What it powers</span>
          <h2 className="h2">One forecast, two live uses.</h2>
          <div className="powers">
            {rec.ok ? <AgentPanel decisions={rec.agent} book={book} limit={3} compact /> : <p className="state">The mirror node did not answer.</p>}
            <HookPanel hook={hk} scores={scoreBySeq} stamps={rec.ok ? rec.stamps : null} />
          </div>
        </section>

        <section className="block" id="names">
          <span className="kicker">ENS</span>
          <h2 className="h2">Every trader has a name.</h2>
          <p className="lead-p">
            The crowd is published as an ENS subtree on Sepolia. This list is read from ENS, not from Morado&apos;s code: any ENS-aware tool resolves the same names
            and records, and each persona&apos;s page lets you question it.
          </p>
          <EnsTree fleet={ens} limit={5} />
        </section>

        <section className="block" id="questions">
          <span className="kicker">Questions</span>
          <h2 className="h2">Five short answers.</h2>
          <Faq bots={bots} />
        </section>

        <Footer />
      </div>
    </main>
  );
}
