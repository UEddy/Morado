// The full forecast record, one row per sealed forecast: the call, how far ahead it was sealed, what actually
// happened, the baselines on the same window, and (HBAR) the agent's decision on it.
import { ACTION, BAND, DIRECTION, day, duration, hhmm, short } from "../lib/format";
import { hashscanMessage, key, mirrorMessage, topicFor } from "../lib/record";
import { Confidence } from "./Confidence";
import { GATE } from "../../lib/confidence.mjs";
import { bugNote } from "../../lib/record-notes.mjs";
import { feePct } from "../lib/hook";

const word = (hit) => (hit ? "hit" : "miss");

export function ForecastList({ forecasts, now, showMarket, hookUpdates = [] }) {
  // Hook fee updates made before the confidence gate existed, by the forecast they followed.
  const preGate = new Map(hookUpdates.filter((u) => u.time && u.time < GATE.at).map((u) => [key(topicFor(u.time), u.hcsSeq), u]));
  if (!forecasts.length) return <p className="state">No forecast has been sealed yet.</p>;
  return (
    <ol className="fl">
      {forecasts.map((f) => {
        const s = f.score;
        const open = !s && f.end > now;
        return (
          <li key={f.seq} className={s ? "scored" : ""}>
            <div className="fl-when">
              <a className="num" href={hashscanMessage(f.consensusTimestamp, f.topic)} target="_blank" rel="noreferrer">
                HCS {f.seq}
              </a>
              {showMarket && <span className="muted">{f.market.toUpperCase()}</span>}
              <span className="num muted">
                {day(f.start)}, {hhmm(f.start)} to {hhmm(f.end)} UTC
              </span>
              <span className="muted">sealed {duration(f.lead)} before</span>
            </div>
            <div className="fl-call">
              <span className={f.direction === "buy" ? "act buy" : ""}>{DIRECTION[f.direction]}</span>
              <span className="muted">{BAND[f.band]}</span>
              <Confidence forecast={f} />
              {f.market === "eth" && preGate.get(key(f.topic, f.seq)) && (
                <span className="conf muted">
                  The hook {preGate.get(key(f.topic, f.seq)).fee > preGate.get(key(f.topic, f.seq)).prevFee ? "raised the fee to" : "kept the fee at"}{" "}
                  <span className="num">{feePct(preGate.get(key(f.topic, f.seq)).fee)}</span> after this forecast, {GATE.note}.
                </span>
              )}
            </div>
            <div className="fl-out">
              {s ? (
                <>
                  <span>
                    What happened: {DIRECTION[s.direction].toLowerCase()}, {BAND[s.band]}.{" "}
                    <b>
                      Direction {word(s.directionHit)}, band {word(s.bandHit)}.
                    </b>
                  </span>
                  {s.baselines && (
                    <span className="muted">
                      Persistence said {s.baselines.persistence[0]} and {s.baselines.persistence[1]}; momentum said {s.baselines.momentum[0]}.
                    </span>
                  )}
                  <span className="muted num">
                    Net flow ${Math.round(s.netFlowUsd).toLocaleString("en-US")} of ${Math.round(s.volumeUsd).toLocaleString("en-US")} volume, realized volatility{" "}
                    {(s.realizedVol * 100).toFixed(2)}%.{" "}
                    <a href={hashscanMessage(s.consensusTimestamp, s.topic)} target="_blank" rel="noreferrer">
                      score HCS {s.seq}
                    </a>
                  </span>
                </>
              ) : open ? (
                <span className="muted">
                  {f.start > now ? "Window opens" : "Window open"}; scored about <span className="num">{hhmm(f.end + 35 * 60)}</span> UTC.
                </span>
              ) : (
                <span className="muted">Window closed; the next scoring run writes its score.</span>
              )}
              {f.decision && (
                <span className="muted">
                  Agent: {ACTION[f.decision.action]}
                  {f.decision.tradeUsd !== undefined ? ` $${f.decision.tradeUsd.toFixed(2)}` : ""}
                  {f.decision.reason ? `, ${f.decision.reason}` : ""}.
                </span>
              )}
              {f.decision && bugNote(f.decision.topic, f.decision.seq) && <span className="conf muted">Labelled: {bugNote(f.decision.topic, f.decision.seq)}.</span>}
              <span className="fl-verify">
                <a className="num" href={mirrorMessage(f.seq, f.topic)} target="_blank" rel="noreferrer">
                  raw message
                </a>
                <a className="num" href={hashscanMessage(f.answersAt, f.topic)} target="_blank" rel="noreferrer">
                  persona answers, HCS {f.answersSeq}
                </a>
                <span className="num muted">{short(f.answers, 14, 6)}</span>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
