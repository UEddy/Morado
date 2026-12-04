// A market's crowd as one row of stars (symbol 1), each sized by its real share of volume and lit by its
// committed answer: buyers in Morado light, sellers grey, holders dim. Server-rendered SVG.
const W = 1000, H = 120;

export function CrowdStrip({ personas, answers, label }) {
  const xs = [...personas].sort((a, b) => b.share - a.share);
  const r = (s) => 3 + 46 * Math.sqrt(s);
  const gap = 10;
  const total = xs.reduce((t, p) => t + 2 * r(p.share) + gap, -gap);
  const k = Math.min(1, (W - 20) / total);
  let x = 10;
  const stars = xs.map((p) => {
    const rr = r(p.share) * k;
    const s = { p, x: x + rr, r: Math.max(rr, 3), a: answers?.[p.id] };
    x += 2 * rr + gap * k;
    return s;
  });
  return (
    <svg className="strip" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <line className="strip-horizon" x1="0" x2={W} y1={H - 6} y2={H - 6} />
      {stars.map(({ p, x, r, a }) => {
        const cls = a ? `st ${a.action}` : "st none";
        const o = a?.action === "buy" ? 0.55 + 0.45 * a.intensity : a?.action === "sell" ? 0.95 - 0.45 * a.intensity : 1;
        return (
          <g key={p.id}>
            <title>{`${p.label}: ${(p.share * 100).toFixed(p.share >= 0.1 ? 1 : 2)}% of volume${a ? `, ${a.action} ${a.intensity.toFixed(2)}` : ""}`}</title>
            {a?.action === "buy" && <circle className="st-halo" cx={x} cy={H / 2 - 6} r={r + 6 + 10 * a.intensity} />}
            <circle className={cls} cx={x} cy={H / 2 - 6} r={r} opacity={o} />
          </g>
        );
      })}
    </svg>
  );
}

// The volume-weighted split of the latest answers: how much of the crowd buys, sells and holds.
export function split(personas, answers) {
  const out = { buy: 0, sell: 0, hold: 0 };
  if (!answers) return null;
  for (const p of personas) {
    const a = answers[p.id];
    if (a) out[a.action] += p.share;
  }
  return out;
}
