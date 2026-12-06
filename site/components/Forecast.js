// The current forecast for one market, sealed on Hedera: direction, band, window and the HCS message.
import { BAND, DIRECTION, duration, hhmm, hhmmss, windowText } from "../lib/format";
import { hashscanMessage } from "../lib/record";
import { Confidence } from "./Confidence";

export function ForecastCall({ forecast, now, nextRun }) {
  if (!forecast)
    return (
      <p className="state">
        No forecast sealed yet. The next window opens at <span className="num">{hhmm(nextRun)}</span> UTC; its forecast is sealed before then.
      </p>
    );
  const sealed = Number(String(forecast.consensusTimestamp).split(".")[0]);
  const stale = forecast.end <= now;
  return (
    <div className="fc">
      <div className="fc-when">
        <span className="num">{windowText(forecast)}</span>
        <span>{stale ? "last sealed window" : forecast.start > now ? "next window" : "this window"}</span>
      </div>
      <div className="fc-call">
        <span className={forecast.direction === "buy" ? "act buy" : ""}>{DIRECTION[forecast.direction]}</span>
        <span className="band">{BAND[forecast.band]}</span>
      </div>
      <Confidence forecast={forecast} className="seal-sub" />
      <a className="seal" href={hashscanMessage(forecast.consensusTimestamp, forecast.topic)} target="_blank" rel="noreferrer">
        <i aria-hidden="true" />
        <span>
          Sealed on Hedera, message <span className="num">{forecast.seq}</span>
        </span>
      </a>
      <div className="seal-sub num">
        {hhmmss(sealed)} UTC, {duration(forecast.start - sealed)} before the window
      </div>
      {stale && (
        <div className="seal-sub">
          The next forecast is for the window opening at <span className="num">{hhmm(nextRun)}</span> UTC, sealed before it opens.
        </div>
      )}
    </div>
  );
}
