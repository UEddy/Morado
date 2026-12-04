import { Header, Footer } from "../../components/Chrome";
import { fleet } from "../../lib/ens";
import { ensApp } from "../../components/Ens";
import accounts from "../../../data/persona-accounts.json";

export const revalidate = 300;
export const metadata = { title: "Personas, Morado" };

export default async function Personas() {
  const ens = await fleet();
  return (
    <main>
      <div className="wrap">
        <Header here="/personas" />
        <section className="page-head">
          <span className="kicker">Personas</span>
          <h1 className="h2">Every trader group, by name.</h1>
          <p className="lead-p">
            This page is built from ENS on Sepolia, not from Morado&apos;s data files: it reads every name registered under morado.eth and each name&apos;s text
            records through the Universal Resolver. Any ENS-aware tool returns the same.
          </p>
          {ens.ok && (
            <p className="state num">
              {Object.values(ens.markets).reduce((t, m) => t + m.personas.length, 0) + Object.keys(ens.markets).length + 1} names resolved at Sepolia block{" "}
              {ens.block.toLocaleString("en-US")}
            </p>
          )}
        </section>
        {!ens.ok ? (
          <p className="state">Sepolia did not answer ({ens.error}), so no persona is listed rather than listed from memory. Reload in a minute.</p>
        ) : (
          Object.entries(ens.markets).map(([m, v]) => (
            <section className="block first" key={m}>
              <span className="kicker">
                <a className="num" href={ensApp(v.name)} target="_blank" rel="noreferrer">
                  {v.name}
                </a>
              </span>
              <h2 className="h2">
                <span className="num">{v.personas.length}</span> {m.toUpperCase()} personas
              </h2>
              <ol className="plist">
                {v.personas.map((p) => (
                  <li key={p.label}>
                    <a className="num pname" href={`/personas/${m}/${p.label}`}>
                      {p.name}
                    </a>
                    <span className="pnums">
                      <span className="num">{p.volumeShare}</span> <span className="muted">of volume</span>
                      {p.stats.wallets !== undefined && (
                        <>
                          , <span className="num">{p.stats.wallets.toLocaleString("en-US")}</span> <span className="muted">wallets</span>
                        </>
                      )}
                    </span>
                    <p className="muted">{p.description}</p>
                    {accounts.accounts[m]?.[p.label] && (
                      <p className="muted">
                        Hedera account{" "}
                        <a className="num" href={`https://hashscan.io/testnet/account/${accounts.accounts[m][p.label]}`} target="_blank" rel="noreferrer">
                          {accounts.accounts[m][p.label]}
                        </a>
                        , which signs this persona&apos;s own answer each window
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))
        )}
        <Footer />
      </div>
    </main>
  );
}
