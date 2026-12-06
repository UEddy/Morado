import crowd from "../crowd.json";
import usage from "../../../data/model-usage.json";
import results from "../../../data/backtest/results.json";
import { Header, Footer } from "../../components/Chrome";
import { full, hashscanMessage } from "../../lib/record";
import { fleet } from "../../lib/ens";
import { hook, feePct } from "../../lib/hook";
import { hbarUsd } from "../../lib/hbar";
import { ago, dayTime, hhmm, nextWindow } from "../../lib/format";
import { ASK, FREE_PER_DAY, MIN_BALANCE_TINYBAR, balanceTinybar, freeSealsSince, hashscanAsk, pacificDayStart, readAsk } from "../../../ledger/ask.mjs";

// The Ask topic: sealed answers, today's free-text seals against the cap, and the paying account's balance.
async function askRecord() {
  if (!ASK.topic) return { setup: false };
  try {
    const [rec, today, balance] = await Promise.all([readAsk(), freeSealsSince(pacificDayStart()), balanceTinybar(ASK.account)]);
    return { setup: true, ok: true, free: rec.filter((m) => m.kind === "free").length, presets: rec.filter((m) => m.kind === "preset").length, last: rec.at(-1), today, balance };
  } catch (e) {
    return { setup: true, ok: false, error: "The mirror node did not answer." };
  }
}

export const revalidate = 60;
export const metadata = { title: "Status, Morado" };

function Row({ name, ok, state, children }) {
  return (
    <tr>
      <th>{name}</th>
      <td className="st-state">
        <i className={ok ? "on" : "off"} aria-hidden="true" />
        {state}
      </td>
      <td className="muted">{children}</td>
    </tr>
  );
}

export default async function Status() {
  const now = Date.now() / 1000;
  const [rec, ens, hk, price, ask] = await Promise.all([full(), fleet(), hook(), hbarUsd(), askRecord()]);
  const latestF = (m) => (rec.ok ? rec.forecasts.find((f) => f.market === m) : null);
  const overdue = rec.ok ? rec.forecasts.filter((f) => !f.score && f.end + 3600 < now) : [];
  const lastScore = rec.ok ? rec.forecasts.filter((f) => f.score).sort((a, b) => b.score.at - a.score.at)[0] : null;
  const eth = latestF("eth"), hbar = latestF("hbar");
  const day = Object.keys(usage.days).sort().at(-1);
  const bt = Object.values(results.markets);
  return (
    <main>
      <div className="wrap">
        <Header recordOk={rec.ok} here="/status" />
        <section className="page-head">
          <span className="kicker">Status</span>
          <h1 className="h2">Is everything running?</h1>
          <p className="lead-p">
            Read live as this page loads, at <span className="num">{hhmm(now)}</span> UTC. Each 6-hour window is forecast once and sealed before it opens: the job tries four times, from about
            five hours before, and once the window is sealed the later tries do nothing. The next window opens at{" "}
            <span className="num">{hhmm(nextWindow(now))}</span> UTC. Scores follow each window&apos;s close by about <span className="num">35</span> minutes.
          </p>
        </section>
        <table className="status">
          <tbody>
            {["eth", "hbar"].map((m) => {
              const f = m === "eth" ? eth : hbar;
              const ok = rec.ok && f && f.end > now;
              return (
                <Row key={m} name={`${m.toUpperCase()} forecast`} ok={ok} state={!rec.ok ? "mirror node did not answer" : !f ? "none yet" : ok ? "current" : "behind"}>
                  {f && (
                    <>
                      <a className="num" href={hashscanMessage(f.consensusTimestamp, f.topic)}>
                        HCS {f.seq}
                      </a>
                      , window {hhmm(f.start)} to {hhmm(f.end)} UTC, sealed {ago(f.sealed, now)}
                    </>
                  )}
                </Row>
              );
            })}
            <Row name="Scoring" ok={rec.ok && overdue.length === 0} state={overdue.length ? `${overdue.length} overdue` : "up to date"}>
              {lastScore ? (
                <>
                  Last score{" "}
                  <a className="num" href={hashscanMessage(lastScore.score.consensusTimestamp, lastScore.score.topic)}>
                    HCS {lastScore.score.seq}
                  </a>
                  , {ago(lastScore.score.at, now)}
                </>
              ) : (
                "No window has been scored yet."
              )}
            </Row>
            <Row name="Hedera topic" ok={rec.ok} state={rec.ok ? "answering" : "did not answer"}>
              {rec.ok && rec.lastMessage ? (
                <>
                  Last message <span className="num">{rec.lastMessage.seq}</span> ({rec.lastMessage.type}), {ago(rec.lastMessage.at, now)}
                </>
              ) : (
                rec.error
              )}
            </Row>
            <Row name="Ask topic" ok={ask.ok && ask.balance >= MIN_BALANCE_TINYBAR} state={!ask.setup ? "not set up yet" : !ask.ok ? "did not answer" : ask.balance < MIN_BALANCE_TINYBAR ? "low balance, sealing paused" : ask.today >= FREE_PER_DAY ? "today's seals used" : "sealing"}>
              {!ask.setup ? (
                "Ask the twin answers without sealing until its own topic exists."
              ) : ask.ok ? (
                <>
                  <a className="num" href={hashscanAsk()}>
                    {ASK.topic}
                  </a>
                  : <span className="num">{ask.free}</span> questions and <span className="num">{ask.presets}</span> presets sealed
                  {ask.last ? `, last ${ago(Number(String(ask.last.consensusTimestamp).split(".")[0]), now)}` : ""}; <span className="num">{ask.today}</span> of{" "}
                  <span className="num">{FREE_PER_DAY}</span> today; <span className="num">{(ask.balance / 1e8).toFixed(2)}</span> testnet HBAR left
                </>
              ) : (
                ask.error
              )}
            </Row>
            <Row name="Agent" ok={rec.ok && (!hbar || rec.agent.some((a) => a.topic === hbar.topic && a.forecast === hbar.seq))} state={!rec.ok ? "unknown" : hbar && rec.agent.some((a) => a.topic === hbar.topic && a.forecast === hbar.seq) ? "decided" : "waiting"}>
              {rec.ok && rec.agent.length ? (
                <>
                  Last decision on forecast <span className="num">{rec.agent.at(-1).forecast}</span>: {rec.agent.at(-1).action}, {ago(rec.agent.at(-1).at, now)}
                </>
              ) : (
                "No decision yet."
              )}
            </Row>
            <Row name="Uniswap v4 hook" ok={hk.ok && (!eth || hk.lastHcsSequence === eth.seq)} state={!hk.ok ? "Sepolia did not answer" : eth && hk.lastHcsSequence !== eth.seq ? "behind the latest forecast" : "following"}>
              {hk.ok ? (
                <>
                  Fee <span className="num">{feePct(hk.fee)}</span>, set after forecast <span className="num">{hk.lastHcsSequence}</span>
                  {hk.lastUpdate ? `, ${ago(hk.lastUpdate, now)}` : ""}
                </>
              ) : (
                hk.error
              )}
            </Row>
            {["eth", "hbar"].map((m) => {
              const v = ens.ok ? ens.markets[m] : null;
              const f = m === "eth" ? eth : hbar;
              const ok = v && (!f || (v.latest?.seq === f.seq && (v.latest?.topic ?? f.topic) === f.topic));
              return (
                <Row key={`ens-${m}`} name={`${m}.morado.eth`} ok={ok} state={!ens.ok ? "Sepolia did not answer" : !v ? "not found" : ok ? "resolving, current" : "latest-forecast behind"}>
                  {v ? (
                    <>
                      <span className="num">{v.personas.length}</span> persona names resolve; latest-forecast is HCS <span className="num">{v.latest?.seq}</span>
                    </>
                  ) : (
                    ens.error
                  )}
                </Row>
              );
            })}
            <Row name="Mainnet HBAR price" ok={price !== null} state={price !== null ? "answering" : "did not answer"}>
              {price !== null ? (
                <>
                  <span className="num">${price.toFixed(5)}</span> from SaucerSwap V2 WHBAR/USDC on mainnet, used to value the agent
                </>
              ) : (
                "The mainnet mirror node did not answer."
              )}
            </Row>
            <Row name="Persona data" ok state="fixed for the event">
              Swaps from {dayTime(Date.parse(crowd.markets.eth.summary.from) / 1000)} to {dayTime(Date.parse(crowd.markets.eth.summary.to) / 1000)}; the personas are fixed
              for this build
            </Row>
            <Row name="Backtest" ok={bt.every((m) => m.complete)} state={bt.every((m) => m.complete) ? "complete" : "partial"}>
              Twin answers: {bt.map((m) => `${m.name.split(",")[0]} ${m.twinAnsweredTest} of ${m.sampled}`).join(", ")} sampled test windows
            </Row>
            <Row name="Model quota" ok state={`as of the last commit`}>
              Pacific day {day}: {Object.entries(usage.days[day]).map(([k, v]) => `${k} ${v}`).join(", ")} of {usage.dailyCap} allowed per model (live runs in Actions
              are counted separately)
            </Row>
          </tbody>
        </table>
        <Footer />
      </div>
    </main>
  );
}
