import { notFound } from "next/navigation";
import crowd from "../../crowd.json";
import { Header, Footer } from "../../../components/Chrome";
import Hero from "../../../components/Hero";
import { latest, full, key } from "../../../lib/record";
import { fleet } from "../../../lib/ens";
import { hook } from "../../../lib/hook";
import { hbarUsd } from "../../../lib/hbar";
import { ethHourly } from "../../../lib/prices";
import { agentBook } from "../../../../lib/agent-pnl.mjs";
import { AgentPanel, HookPanel } from "../../../components/Powers";
import { ForecastList } from "../../../components/Record";
import { ensApp } from "../../../components/Ens";
import { BotsStat } from "../../../components/BotsStat";
import { BAND, DIRECTION, duration, hhmm, hhmmss, nextWindow, pct, windowText } from "../../../lib/format";
import { hashscanMessage } from "../../../lib/record";

export const revalidate = 60;
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(crowd.markets).map((m) => ({ m }));

export async function generateMetadata({ params }) {
  const { m } = await params;
  return { title: `${crowd.markets[m]?.name ?? "Market"}, Morado` };
}

const fmt = (n) => n.toLocaleString("en-US");

export default async function Market({ params }) {
  const { m } = await params;
  const mk = crowd.markets[m];
  if (!mk) notFound();
  const now = Date.now() / 1000;
  const [record, rec, ens, hk, price, prices] = await Promise.all([latest(), full(), fleet(), m === "eth" ? hook() : null, m === "hbar" ? hbarUsd() : null, m === "eth" ? ethHourly() : null]);
  const r = record.ok ? record.markets[m] : null;
  const answers = r?.answers ? Object.fromEntries(r.answers.answers.map(([id, action, intensity, reason]) => [id, { action, intensity, reason }])) : null;
  const f = r?.forecast;
  const forecast = f
    ? {
        state: f.end <= now ? "stale" : "live",
        window: windowText(f),
        direction: f.direction,
        directionText: DIRECTION[f.direction],
        bandText: BAND[f.band],
        seq: f.seq,
        link: hashscanMessage(f.consensusTimestamp, f.topic),
        sealedAt: hhmmss(Number(String(f.consensusTimestamp).split(".")[0])),
        lead: duration(f.start - Number(String(f.consensusTimestamp).split(".")[0])),
        nextRun: hhmm(nextWindow(now)),
      }
    : { state: "none", nextRun: hhmm(nextWindow(now)) };
  const ensMarket = ens.ok ? ens.markets[m] : null;
  const byWallets = [...mk.personas].sort((a, b) => b.wallets - a.wallets);
  const totalWallets = mk.personas.reduce((t, p) => t + p.wallets, 0);
  const top = [...mk.personas].sort((a, b) => b.volumeShare - a.volumeShare)[0];
  const forecasts = rec.ok ? rec.forecasts.filter((x) => x.market === m) : [];
  const book = m === "hbar" && rec.ok && price ? agentBook(rec.agent, price) : null;
  const scoreBySeq = new Map(rec.ok ? rec.forecasts.filter((x) => x.score).map((x) => [key(x.topic, x.seq), x.score]) : []);

  return (
    <main>
      <div className="wrap">
        <Header recordOk={record.ok} />
        <section className="page-head">
          <span className="kicker">Market</span>
          <h1 className="h2">{mk.name}</h1>
          {m === "hbar" && mk.personas.find((p) => p.label === "automated-traders") && (
            <BotsStat bots={mk.personas.find((p) => p.label === "automated-traders")} wallets={mk.summary.wallets} days={mk.summary.days} />
          )}
          <p className="lead-p">
            <span className="num">{fmt(mk.summary.swaps)}</span> swaps by <span className="num">{fmt(mk.summary.wallets)}</span> wallets over{" "}
            <span className="num">{mk.summary.days}</span> days, grouped into <span className="num">{mk.personas.length}</span> personas. The largest,{" "}
            {top.label}, is <span className="num">{fmt(top.wallets)}</span> wallets and <span className="num">{pct(top.volumeShare)}</span> of the volume.
          </p>
        </section>
      </div>
      <div className="wrap wrap-wide">
        <div className="market-sky">
          <Hero markets={{ [m]: mk }} answers={{ [m]: answers }} forecasts={{ [m]: forecast }} prices={prices} initial={m} />
        </div>
      </div>
      <div className="wrap">
        <section className="block" id="ens">
          <span className="kicker">ENS</span>
          <h2 className="h2">{ensMarket?.name ?? `${m}.morado.eth`}</h2>
          {!ens.ok ? (
            <p className="state">Sepolia did not answer ({ens.error}), so the records are not shown rather than shown from memory.</p>
          ) : (
            <dl className="facts records">
              <div>
                <dt>agent-context</dt>
                <dd>{ensMarket.context}</dd>
              </div>
              <div>
                <dt>latest-forecast</dt>
                <dd className="num accent">{JSON.stringify(ensMarket.latest)}</dd>
              </div>
              <div>
                <dt>url</dt>
                <dd className="num">{ensMarket.url}</dd>
              </div>
              <div>
                <dt>resolver</dt>
                <dd className="num">{ensMarket.resolver}</dd>
              </div>
            </dl>
          )}
          <p className="state">
            Resolved live through the ENS Universal Resolver on Sepolia.{" "}
            <a href={ensApp(`${m}.morado.eth`)} target="_blank" rel="noreferrer">
              Open in the ENS app
            </a>
            .
          </p>
        </section>

        <section className="block" id="crowd">
          <span className="kicker">The crowd</span>
          <h2 className="h2">By volume, and by wallets.</h2>
          <p className="lead-p">
            Forecasts weight each persona by its share of volume. The same crowd counted by wallets looks very different, so both are shown.
          </p>
          <table className="crowd-table">
            <thead>
              <tr>
                <th>Persona</th>
                <th>Share of volume</th>
                <th>Wallets</th>
                <th className="wide">Latest answer</th>
              </tr>
            </thead>
            <tbody>
              {[...mk.personas]
                .sort((a, b) => b.volumeShare - a.volumeShare)
                .map((p) => {
                  const a = answers?.[p.id];
                  return (
                    <tr key={p.id}>
                      <th>
                        <a href={`/personas/${m}/${p.label}`}>{p.label}</a>
                      </th>
                      <td className="num">{pct(p.volumeShare)}</td>
                      <td className="num">
                        {fmt(p.wallets)} <span className="muted">({pct(p.wallets / totalWallets)})</span>
                      </td>
                      <td className="wide">
                        {a ? (
                          <>
                            <span className={`act ${a.action}`}>{a.action}</span> <span className="num muted">{a.intensity.toFixed(2)}</span>{" "}
                            <span className="muted">{a.reason}</span>
                          </>
                        ) : (
                          <span className="muted">no answer yet</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          <p className="state">
            Most wallets: {byWallets[0].label} (<span className="num">{fmt(byWallets[0].wallets)}</span> wallets, <span className="num">{pct(byWallets[0].volumeShare)}</span> of
            volume).
          </p>
        </section>

        <section className="block" id="record">
          <span className="kicker">The record</span>
          <h2 className="h2">Every {mk.name} forecast.</h2>
          {rec.ok ? <ForecastList forecasts={forecasts} now={now} hookUpdates={hk?.ok ? hk.updates : []} /> : <p className="state">The Hedera mirror node did not answer.</p>}
        </section>

        <section className="block" id="use">
          <span className="kicker">What it powers</span>
          <div className="powers one">
            {m === "hbar" ? rec.ok && <AgentPanel decisions={rec.agent} book={book} limit={20} /> : <HookPanel hook={hk} scores={scoreBySeq} stamps={rec.ok ? rec.stamps : null} />}
          </div>
        </section>
        <Footer />
      </div>
    </main>
  );
}
