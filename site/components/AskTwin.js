"use client";
// Ask the twin. Presets answer instantly from presets.json; free text goes to /api/ask, which answers, or
// says the twin is resting (rate limit, quota, or any failure) and points back to the presets.
import { useMemo, useState } from "react";
import Sky from "./Sky";
import { BAND, DIRECTION, hhmm } from "../lib/format";

const MAX = 240;
const pct = (x) => `${(x * 100).toFixed(x >= 0.1 ? 1 : 2)}%`;

const UNSEALED = {
  cap: "Not sealed on Hedera: today's sealed answers are used up.",
  balance: "Not sealed on Hedera: the Ask account is low on testnet HBAR.",
  timeout: "Not sealed on Hedera: the network did not confirm in time.",
  error: "Not sealed on Hedera: the write failed.",
  offline: "Not sealed on Hedera.",
};

function Seal({ seal, topic }) {
  if (!topic) return null;
  if (seal?.sealed)
    return (
      <a className="seal seal-ask" href={seal.url} target="_blank" rel="noreferrer">
        <i aria-hidden="true" />
        <span>
          Sealed on Hedera, message <span className="num">{seal.seq}</span>
        </span>
      </a>
    );
  return <div className="seal-sub">{UNSEALED[seal?.reason] ?? UNSEALED.offline}</div>;
}

export default function AskTwin({ markets, presets, coming = [], initialMarket = "eth", focus = null, askTopic = null }) {
  const [market, setMarket] = useState(initialMarket);
  const [result, setResult] = useState(() => presets.find((p) => p.market === initialMarket));
  const [text, setText] = useState("");
  const [state, setState] = useState("answered"); // answered | asking | resting | invalid
  const [note, setNote] = useState("");
  const mk = markets[market];
  const mine = presets.filter((p) => p.market === market);
  const pending = presets.length === 0 ? coming.filter((p) => p.market === market) : [];
  const answers = useMemo(() => (result && result.market === market ? Object.fromEntries(result.answers.map((a) => [a.id, a])) : null), [result, market]);

  const pickMarket = (m) => {
    setMarket(m);
    setResult(presets.find((p) => p.market === m));
    setState("answered");
  };
  const ask = async (e) => {
    e.preventDefault();
    const scenario = text.trim();
    if (scenario.length < 8) return (setState("invalid"), setNote("Describe the scenario in a few more words."));
    setState("asking");
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ market, scenario }) });
      const body = await res.json();
      if (body.state === "answered") return (setResult(body), setState("answered"));
      if (body.state === "invalid") return (setState("invalid"), setNote(body.reason));
      setState("resting");
    } catch {
      setState("resting");
    }
  };

  // A persona opened from its ENS name is listed first and marked.
  const rows = result && result.market === market ? [...mk.personas].sort((a, b) => (b.label === focus) - (a.label === focus) || b.volumeShare - a.volumeShare).map((p) => ({ p, a: answers?.[p.id] })) : [];
  const focused = focus && mk.personas.find((p) => p.label === focus);

  return (
    <>
      <div className="wrap ask-controls">
        <div className="seg" role="group" aria-label="Market">
          {Object.entries(markets).map(([k, v]) => (
            <button key={k} aria-pressed={market === k} onClick={() => pickMarket(k)}>
              {v.name}
            </button>
          ))}
        </div>
        {pending.length > 0 && (
          <div className="coming" role="status">
            <div className="coming-head">
              <span className="pulse" aria-hidden="true" />
              <b>Preset scenarios are coming.</b>
            </div>
            <p>
              Each one is asked of the whole crowd in a single batch, against the latest answers sealed on Hedera. They
              appear here as soon as that batch lands. Until then, write your own below.
            </p>
            <ul aria-label="Scenarios on the way">
              {pending.map((p) => (
                <li key={p.id} className={p.label === focus ? "focus" : ""}>{p.scenario}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="presets" role="list" aria-label="Preset scenarios" hidden={mine.length === 0}>
          {mine.map((p) => (
            <button key={p.id} role="listitem" className={`preset${result?.id === p.id ? " on" : ""}${state === "resting" ? " glow" : ""}`} onClick={() => (setResult(p), setState("answered"))}>
              {p.scenario}
            </button>
          ))}
        </div>
        <form className="ask-form" onSubmit={ask}>
          <label htmlFor="scenario" className="state">
            Or write your own
          </label>
          <div className="ask-row">
            <input id="scenario" value={text} maxLength={MAX} onChange={(e) => setText(e.target.value)} placeholder={market === "eth" ? "ETH drops 3% while gas spikes" : "HBAR rallies 4% overnight"} autoComplete="off" />
            <button className="btn-primary" type="submit" disabled={state === "asking"}>
              {state === "asking" ? "The crowd is answering" : "Ask the twin"}
            </button>
          </div>
          <span className="state num">
            {text.length} / {MAX}
          </span>
          {askTopic && (
            <p className="state ask-public">
              Questions are public. Your question and the crowd&apos;s answer are written to Hedera topic <span className="num">{askTopic}</span>, where anyone can read them. Leave out anything private.
            </p>
          )}
        </form>
        {focused && (
          <p className="state">
            Asking for <span className="num">{focus}.{market}.morado.eth</span>: its answer is listed first below the sky, beside the rest of the crowd.
          </p>
        )}
        {state === "resting" && (
          <div className="resting" role="status">
            <b>The twin is resting.</b> It answers a few new questions an hour on a free model allowance.{" "}
            {presets.length > 0 ? "Try a preset scenario above: each was asked the same way, of the same crowd." : "Preset scenarios are on their way; try again in a little while."}
          </div>
        )}
        {state === "invalid" && (
          <div className="resting" role="status">
            {note}
          </div>
        )}
      </div>

      <Sky key={`${market}:${result?.id ?? result?.scenario}`} market={mk} answers={state === "asking" ? null : answers} prices={null} marketKey={market} onSettled={() => {}}>
        {result && result.market === market && state !== "asking" && (
          <div className="beyond in ask-call" aria-live="polite">
            <div className="beyond-when">
              <span>if this happens</span>
              <span className="ask-scenario">{result.scenario}</span>
            </div>
            <div className="call">
              <span className={result.direction === "buy" ? "act buy" : ""}>{DIRECTION[result.direction]}</span>
              <span className="band">{BAND[result.band]}</span>
            </div>
            <Seal seal={result.seal} topic={askTopic} />
            <div className="seal-sub">
              A scenario, not a forecast. Asked against the market at <span className="num">{hhmm(result.asOf)}</span> UTC (forecast record message <span className="num">{result.contextSeq}</span>), {result.source === "live" ? "answered live" : "precomputed"} by <span className="num">{result.model}</span>.
            </div>
          </div>
        )}
      </Sky>

      <div className="wrap">
        {rows.length > 0 && state !== "asking" && (
          <section className="answers">
            <h2 className="h3">How each group answers</h2>
            <ol>
              {rows.map(({ p, a }) => (
                <li key={p.id} className={p.label === focus ? "focus" : ""}>
                  <span className="who">
                    <b>{p.label}</b>
                    <span className="num">{pct(p.volumeShare)} of volume</span>
                  </span>
                  {a ? (
                    <>
                      <span className={`act ${a.action}`}>
                        {a.action} <span className="num">{a.intensity.toFixed(2)}</span>
                      </span>
                      <span className="why">{a.reason}</span>
                    </>
                  ) : (
                    <span className="why">No answer</span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </>
  );
}
