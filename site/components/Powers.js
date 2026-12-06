// What the forecast powers, read live: the Hedera agent's decisions (from HCS) valued at mainnet prices,
// and the Uniswap v4 hook's fee on Sepolia with the forecast each change followed.
import { ACTION, BAND, dayTime, short, usd } from "../lib/format";
import { hashscanMessage, hashscanTx, key, topicFor } from "../lib/record";
import { GATE } from "../../lib/confidence.mjs";
import { bugNote } from "../../lib/record-notes.mjs";
import calibration from "../../data/calibration.json";

const ethHigh = calibration.confidence?.markets.eth.band.high;
import { etherscan } from "../lib/sepolia";
import { feePct, HOOK } from "../lib/hook";

const HOOK_ADDRESS = HOOK.address;

// The agent's book beside simply holding, at mainnet prices, for the /record side-by-side with the twin's live scores.
export function AgentBook({ book, price }) {
  return (
    <div className="rt">
      <div className="rt-head">
        <span className="tag tag-live">LIVE</span>
        <b>The agent against holding</b>
        {book && (
          <span className="num muted">
            {book.decisions} decisions
          </span>
        )}
      </div>
      {!book || price === null ? (
        <p className="state">No agent decision is recorded yet, or the mainnet price did not answer, so no figure is shown rather than an old one.</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th>At mainnet price {usd(price, 4)}</th>
                <th>HBAR</th>
                <th>USDC</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              <tr className="twin">
                <th>The agent</th>
                <td className="num">{book.book.hbar.toFixed(2)}</td>
                <td className="num">{book.book.usdc.toFixed(2)}</td>
                <td className="num">{usd(book.valueUsd)}</td>
              </tr>
              <tr>
                <th>Simply holding</th>
                <td className="num">{book.start.hbar.toFixed(2)}</td>
                <td className="num">{book.start.usdc.toFixed(2)}</td>
                <td className="num">{usd(book.holdValueUsd)}</td>
              </tr>
            </tbody>
          </table>
          <p className="state">
            Against holding: <b className="num">{usd(book.pnlUsd)}</b>, after <span className="num">{usd(book.feesUsd)}</span> in network fees and feed payments.{" "}
            {book.traded} traded, {book.held} held, {book.skipped} skipped. Executed on testnet, measured at mainnet prices (SaucerSwap V2 WHBAR/USDC 0.15%).
          </p>
        </>
      )}
    </div>
  );
}

export function AgentPanel({ decisions, book, limit = 4, compact }) {
  const rows = [...decisions].reverse().slice(0, limit);
  return (
    <div className="pw">
      <div className="pw-head">
        <span className="kicker">Hedera</span>
        <h3 className="h3">The agent trades on it.</h3>
        <p className="muted">
          A Morado agent buys each HBAR forecast from Morado&apos;s paid feed over x402, checks it against Hedera, then decides once: buy, sell, hold, or skip
          when the fee would eat the trade. It executes on SaucerSwap testnet and records every decision on Hedera with the forecast it followed and its payment.
        </p>
      </div>
      {!decisions.length ? (
        <p className="state">No decision recorded yet. The agent decides after each HBAR forecast window opens.</p>
      ) : (
        <>
          {book && (
            <dl className="facts">
              <div>
                <dt>Against simply holding</dt>
                <dd className="num">{usd(book.pnlUsd)}</dd>
              </div>
              <div>
                <dt>Network fees and feed payments</dt>
                <dd className="num">{usd(book.feesUsd)}</dd>
              </div>
              <div>
                <dt>Decisions</dt>
                <dd className="num">
                  {book.traded} traded, {book.held} held, {book.skipped} skipped
                </dd>
              </div>
            </dl>
          )}
          <p className="label-line">Executed on testnet, measured at mainnet prices (SaucerSwap V2 WHBAR/USDC 0.15%).</p>
          <ol className="log">
            {rows.map((d) => (
              <li key={d.seq}>
                <span className={d.action === "buy_whbar" ? "act buy" : "act"}>{ACTION[d.action] ?? d.action}</span>
                <span className="log-what">
                  {d.tradeUsd !== undefined && (
                    <>
                      <span className="num">{usd(d.tradeUsd)}</span> at <span className="num">{usd(d.priceUsd, 4)}</span>, fee <span className="num">{usd(d.feeUsd ?? 0)}</span>.{" "}
                    </>
                  )}
                  {d.reason && <span className="muted">{d.reason} </span>}
                  {bugNote(d.topic, d.seq) && <span className="muted">Labelled: {bugNote(d.topic, d.seq)}. </span>}
                  {d.sizeReason && !compact && <span className="muted">{d.sizeReason}. </span>}
                  {d.x402?.tx && !compact && (
                    <span className="muted">
                      Paid <span className="num">{d.x402.hbar}</span> HBAR for the feed (
                      <a href={hashscanTx(d.x402.tx)} target="_blank" rel="noreferrer">x402 payment</a>
                      ).{" "}
                    </span>
                  )}
                  {d.x402?.note && !compact && <span className="muted">Feed: {d.x402.note}. </span>}
                  {d.deposit?.usdc > 0 && !compact && <span className="muted">Funded with <span className="num">{d.deposit.usdc}</span> test USDC (counted as funding, not profit). </span>}
                  <a href={hashscanMessage(d.forecastAt, d.topic)} target="_blank" rel="noreferrer">
                    forecast <span className="num">{d.forecast}</span>
                  </a>
                </span>
                <span className="log-links">
                  {d.tx && !compact && (
                    <a className="num" href={hashscanTx(d.tx)} target="_blank" rel="noreferrer">
                      trade
                    </a>
                  )}
                  <a className="num" href={hashscanMessage(d.consensusTimestamp, d.topic)} target="_blank" rel="noreferrer">
                    HCS {d.seq}
                  </a>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

export function HookPanel({ hook, scores, stamps }) {
  return (
    <div className="pw">
      <div className="pw-head">
        <span className="kicker">Uniswap v4</span>
        <h3 className="h3">A pool prices itself with it.</h3>
        <p className="muted">
          MoradoFeeHook sets the swap fee of a Sepolia v4 pool from the ETH twin&apos;s volatility band, but only on calls the twin has proven on its training
          windows: a call whose calibrated confidence is below its training base rate leaves the fee where it is.
          {ethHigh && ethHigh.confidence < ethHigh.base
            ? ` Its high-volatility calls do not pass today (right on ${ethHigh.hits} of ${ethHigh.calls} training windows), so on those it holds.`
            : ""}{" "}
          Each change names the Hedera message of the forecast it followed.
        </p>
      </div>
      {!hook.ok ? (
        <p className="state">Sepolia did not answer ({hook.error}), so no fee is shown rather than an old one.</p>
      ) : (
        <>
          <dl className="facts">
            <div>
              <dt>Fee every swap pays now</dt>
              <dd className="num">{feePct(hook.fee)}</dd>
            </div>
            <div>
              <dt>Bounds, fixed at deploy</dt>
              <dd className="num">
                {feePct(hook.minFee)} to {feePct(hook.maxFee)}
              </dd>
            </div>
            <div>
              <dt>Hook</dt>
              <dd>
                <a className="num" href={etherscan("address", HOOK_ADDRESS)} target="_blank" rel="noreferrer">
                  {short(HOOK_ADDRESS)}
                </a>
              </dd>
            </div>
          </dl>
          {hook.updates.length === 0 ? (
            <p className="state">The fee has not changed since deploy.</p>
          ) : (
            <ol className="log">
              {hook.updates.slice(0, 4).map((u) => {
                const s = scores?.get(key(topicFor(u.time ?? 0), u.hcsSeq));
                return (
                  <li key={u.tx}>
                    <span className="act">
                      Fee <span className="num">{feePct(u.fee)}</span>
                    </span>
                    <span className="log-what">
                      <span className="muted">{u.time ? dayTime(u.time) : ""}, after </span>
                      <a href={hashscanMessage(stamps?.get(key(topicFor(u.time ?? 0), u.hcsSeq)), topicFor(u.time ?? 0))} target="_blank" rel="noreferrer">
                        forecast <span className="num">{u.hcsSeq}</span>
                      </a>
                      <span className="muted">
                        . {s ? `What followed: ${BAND[s.band]} (realized ${(s.realizedVol * 100).toFixed(2)}%).` : "Its window has not been scored yet."}
                        {u.time && u.time < GATE.at ? ` Set ${GATE.note}.` : ""}
                      </span>
                    </span>
                    <span className="log-links">
                      <a className="num" href={etherscan("tx", u.tx)} target="_blank" rel="noreferrer">
                        tx
                      </a>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
