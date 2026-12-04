const pad = (n) => String(n).padStart(2, "0");
export const hhmm = (s) => {
  const d = new Date(s * 1000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
export const hhmmss = (s) => {
  const d = new Date(s * 1000);
  return `${hhmm(s)}:${pad(d.getUTCSeconds())}`;
};
export const day = (s) => new Date(s * 1000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const windowText = (f) => `${hhmm(f.start)} to ${hhmm(f.end)} UTC`;
export const duration = (sec) => {
  const m = Math.round(Math.abs(sec) / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
export const signed = (x, d = 3) => (x > 0 ? "+" : x < 0 ? "-" : "") + Math.abs(x).toFixed(d);
export const DIRECTION = { buy: "Buy pressure", sell: "Sell pressure", neutral: "No clear pressure" };
export const BAND = { low: "low volatility", normal: "normal volatility", high: "high volatility" };
// Forecast runs: 05:25, 11:25, 17:25, 23:25 UTC.
export function nextRun(now) {
  const d = new Date(now * 1000);
  for (let i = 0; i < 8; i++) {
    const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 5 + 6 * i, 25) / 1000;
    if (t > now) return t;
  }
}
