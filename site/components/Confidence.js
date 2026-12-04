// The forecast's calibrated confidence for its direction and its volatility band, from training windows only
// (data/calibration.json, lib/confidence.mjs), beside the training base rate it is gated against.
import calibration from "../../data/calibration.json";
import { confidenceOf } from "../../lib/confidence.mjs";

const pc = (x) => `${Math.round(x * 100)}%`;

export function Confidence({ forecast, className = "" }) {
  if (forecast.calibration && forecast.calibration !== calibration.version) return null;
  const parts = [
    ["direction", confidenceOf(calibration, forecast.market, "direction", forecast.direction)],
    ["volatility", confidenceOf(calibration, forecast.market, "band", forecast.band)],
  ].filter(([, c]) => c);
  if (!parts.length) return null;
  return (
    <span className={`conf muted ${className}`}>
      Calibrated confidence:{" "}
      {parts.map(([name, c], i) => (
        <span key={name}>
          {i ? "; " : ""}
          {name} <span className="num">{pc(c.value)}</span> vs base <span className="num">{pc(c.threshold)}</span>
          {c.low ? " (low)" : ""}
        </span>
      ))}
    </span>
  );
}
