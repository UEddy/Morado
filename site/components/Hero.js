"use client";
import { useState } from "react";
import Sky from "./Sky";

export default function Hero({ markets, answers, forecasts, prices, initial = "eth" }) {
  const [market, setMarket] = useState(initial);
  const many = Object.keys(markets).length > 1;
  const [revealed, setRevealed] = useState(false);
  const f = forecasts[market];
  return (
    <Sky key={market} market={markets[market]} answers={answers[market]} prices={market === "eth" ? prices : null} marketKey={market} onSettled={() => setRevealed(true)}>
      {many && (
      <div className="seg sky-switch" role="group" aria-label="Market">
        {Object.entries(markets).map(([k, v]) => (
          <button key={k} aria-pressed={market === k} onClick={() => (setRevealed(false), setMarket(k))}>
            {v.name}
          </button>
        ))}
      </div>
      )}
      <div className={`beyond${revealed ? " in" : ""}`} aria-live="polite">
        {f.state === "none" && (
          <p className="state">
            No forecast sealed yet. The next window opens at <span className="num">{f.nextRun}</span> UTC; its forecast is sealed before then.
          </p>
        )}
        {f.state !== "none" && (
          <>
            <div className="beyond-when">
              <span className="num">{f.window}</span>
              <span>{f.state === "stale" ? "last sealed window" : "next 6 hours"}</span>
            </div>
            <div className="call">
              <span className={f.direction === "buy" ? "act buy" : ""}>{f.directionText}</span>
              <span className="band">{f.bandText}</span>
            </div>
            <a className="seal" href={f.link} target="_blank" rel="noreferrer">
              <i aria-hidden="true" />
              <span>
                Sealed on Hedera, message <span className="num">{f.seq}</span>
              </span>
            </a>
            <div className="seal-sub num">
              {f.sealedAt} UTC, {f.lead} before the window
            </div>
            {f.state === "stale" && (
              <div className="seal-sub">
                The next forecast is for the window opening at <span className="num">{f.nextRun}</span> UTC, sealed before it opens.
              </div>
            )}
          </>
        )}
      </div>
    </Sky>
  );
}
