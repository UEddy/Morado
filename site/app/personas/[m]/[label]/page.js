import { Header, Footer } from "../../../../components/Chrome";
import { persona } from "../../../../lib/ens";
import { latest, hashscanMessage } from "../../../../lib/record";
import { ensApp } from "../../../../components/Ens";
import crowd from "../../../crowd.json";
import accounts from "../../../../../data/persona-accounts.json";

export const revalidate = 300;

export async function generateMetadata({ params }) {
  const { m, label } = await params;
  return { title: `${label}.${m}.morado.eth, Morado` };
}

const STAT_LABELS = {
  wallets: "Wallets",
  trades: "Trades in 60 days",
  medianTrades60d: "Median trades per wallet",
  medianTradeUsd: "Median trade, USD",
  buyVolumePct: "Buy share of volume, %",
  buyPctAfter1hDrop1pct: "Buys after a 1 h drop of 1% or more, %",
  sellPctAfter1hRise1pct: "Sells after a 1 h rise of 1% or more, %",
  medianMinutesToReact: "Median minutes to react to a move",
};

export default async function PersonaPage({ params }) {
  const { m, label } = await params;
  const [p, record] = await Promise.all([persona(m, label), latest()]);
  const market = crowd.markets[m];
  const name = `${label}.${m}.morado.eth`;
  const r = record.ok ? record.markets[m] : null;
  const answer = p.ok && p.found && r?.answers ? r.answers.answers.find(([id]) => id === p.stats.id) : null;
  return (
    <main>
      <div className="wrap">
        <Header />
        <section className="page-head">
          <span className="kicker">
            <a href="/personas">Personas</a> / {market?.name ?? m}
          </span>
          <h1 className="h2 pname-h num">{name}</h1>
        </section>
        {!p.ok ? (
          <p className="state">Sepolia did not answer ({p.error}), so this name&apos;s records are not shown rather than shown from memory.</p>
        ) : !p.found ? (
          <p className="state">
            <span className="num">{name}</span> has no Morado persona records on Sepolia ENS. See <a href="/personas">every persona</a>.
          </p>
        ) : (
          <>
            <p className="lead-p big-p">{p.description}</p>
            <div className="persona-grid">
              <section>
                <h2 className="h3">Its latest answer</h2>
                {answer ? (
                  <div className="p-answer">
                    <div>
                      <span className={`act ${answer[1]}`}>{answer[1]}</span> <span className="num">{answer[2].toFixed(2)}</span>
                    </div>
                    <p>{answer[3]}</p>
                    <p className="state">
                      For the window sealed in{" "}
                      <a className="num" href={hashscanMessage(r.forecast.consensusTimestamp, r.forecast.topic)} target="_blank" rel="noreferrer">
                        HCS {r.forecast.seq}
                      </a>
                      ; its answer is in{" "}
                      <a className="num" href={hashscanMessage(r.answers.consensusTimestamp, r.answers.topic)} target="_blank" rel="noreferrer">
                        HCS {r.answers.seq}
                      </a>
                      .
                    </p>
                  </div>
                ) : (
                  <p className="state">No sealed answer yet.</p>
                )}
                <a className="btn-primary" href={`/ask?market=${m}&persona=${label}`}>
                  Question it
                </a>
              </section>
              <section>
                <h2 className="h3">Its statistics</h2>
                <dl className="facts">
                  <div>
                    <dt>Share of volume</dt>
                    <dd className="num">{p.volumeShare}</dd>
                  </div>
                  {Object.entries(STAT_LABELS)
                    .filter(([k]) => p.stats[k] !== undefined)
                    .map(([k, l]) => (
                      <div key={k}>
                        <dt>{l}</dt>
                        <dd className="num">{Number(p.stats[k]).toLocaleString("en-US")}</dd>
                      </div>
                    ))}
                </dl>
              </section>
            </div>
            <section className="block first">
              <h2 className="h3">Its ENS records, as resolved</h2>
              <dl className="facts records">
                <div>
                  <dt>description</dt>
                  <dd>{p.description}</dd>
                </div>
                <div>
                  <dt>volume-share</dt>
                  <dd className="num">{p.volumeShare}</dd>
                </div>
                <div>
                  <dt>stats</dt>
                  <dd className="num">{JSON.stringify(p.stats)}</dd>
                </div>
                <div>
                  <dt>agent-endpoint[web]</dt>
                  <dd className="num">{p.endpoint}</dd>
                </div>
                <div>
                  <dt>resolver</dt>
                  <dd className="num">{p.resolver}</dd>
                </div>
              </dl>
              {accounts.accounts[m]?.[label] && (
                <p className="state">
                  Its own Hedera testnet account,{" "}
                  <a className="num" href={`https://hashscan.io/testnet/account/${accounts.accounts[m][label]}`} target="_blank" rel="noreferrer">
                    {accounts.accounts[m][label]}
                  </a>
                  , signs its answer to every forecast window. Listed from data/persona-accounts.json, not ENS.
                </p>
              )}
              <p className="state">
                <a href={ensApp(name)} target="_blank" rel="noreferrer">
                  Open in the ENS app
                </a>
              </p>
            </section>
          </>
        )}
        <Footer />
      </div>
    </main>
  );
}
