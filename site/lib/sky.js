// Where each star sits. Stars of one behaviour family form a constellation; families sit at fixed
// places in the sky so the picture is stable from visit to visit. Pure: used on server and client.
import { packSiblings } from "d3-hierarchy";

export const FAMILIES = {
  automated: { name: "automated", at: [0.62, 0.6] },
  twoWay: { name: "two-way traders", at: [0.36, 0.56] },
  dip: { name: "dip buyers", at: [0.1, 0.34] },
  rally: { name: "rally sellers", at: [0.66, 0.2] },
  occasional: { name: "occasional", at: [0.12, 0.84] },
};

export function family(p) {
  if (p.kind === "occasional") return "occasional";
  if (p.label === "automated-traders") return "automated";
  const s = p.stats;
  if (s.buyShareAfterDrop !== null && s.buyShareAfterDrop >= 0.7 && (s.sellShareAfterRise ?? 0) < 0.6) return "dip";
  if (s.sellShareAfterRise !== null && s.sellShareAfterRise >= 0.7 && (s.buyShareAfterDrop ?? 0) < 0.6) return "rally";
  return "twoWay";
}

// width, height: the star field in px. weight: "volume" | "wallets".
export function placeStars(personas, width, height, weight = "volume", { top = 30 } = {}) {
  const total = personas.reduce((s, p) => s + (weight === "volume" ? p.volumeShare : p.wallets), 0);
  const R = Math.min(width, height) * 0.17;
  const groups = {};
  for (const p of personas) {
    const share = (weight === "volume" ? p.volumeShare : p.wallets) / total;
    const f = family(p);
    (groups[f] ??= []).push({ id: p.id, family: f, share, r: Math.max(4, Math.sqrt(share) * R) });
  }
  const out = [];
  const labels = [];
  for (const [f, stars] of Object.entries(groups)) {
    stars.sort((a, b) => b.r - a.r);
    const pad = Math.max(10, Math.min(width, height) * 0.03);
    packSiblings(stars.map((s) => Object.assign(s, { r: s.r + pad })));
    const [ax, ay] = FAMILIES[f].at;
    for (const s of stars) {
      s.r -= pad;
      s.x += ax * width;
      s.y += ay * height;
      out.push(s);
    }
    const top = Math.min(...stars.map((s) => s.y - s.r));
    const left = Math.min(...stars.map((s) => s.x - s.r));
    labels.push({ family: f, name: FAMILIES[f].name, count: stars.length, x: left, y: top - 12 });
  }
  fit(out, labels, width, height, top);
  return { stars: out, labels, lines: constellationLines(out) };
}

// Minimum spanning tree inside each family: the thin constellation strokes.
function constellationLines(stars) {
  const lines = [];
  const byFamily = {};
  for (const s of stars) (byFamily[s.family] ??= []).push(s);
  for (const group of Object.values(byFamily)) {
    if (group.length < 2) continue;
    const inTree = [group[0]];
    const rest = group.slice(1);
    while (rest.length) {
      let best = null;
      for (const a of inTree)
        for (const b of rest) {
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (!best || d < best.d) best = { a, b, d };
        }
      lines.push([best.a.id, best.b.id]);
      inTree.push(best.b);
      rest.splice(rest.indexOf(best.b), 1);
    }
  }
  return lines;
}

// Scales and centres the whole sky (positions and radii together, so nothing overlaps) into the field.
// The bottom strip (CAPTION px) stays clear for the caption under the sky.
const CAPTION = 44;
function fit(stars, labels, width, height, top = 30) {
  const pad = 14, bottom = CAPTION;
  const x0 = Math.min(...stars.map((s) => s.x - s.r)), x1 = Math.max(...stars.map((s) => s.x + s.r));
  const y0 = Math.min(...stars.map((s) => s.y - s.r)) - 16, y1 = Math.max(...stars.map((s) => s.y + s.r));
  const k = Math.min(1, (width - 2 * pad) / (x1 - x0), (height - top - bottom) / (y1 - y0));
  const dx = pad + (width - 2 * pad - (x1 - x0) * k) / 2 - x0 * k;
  const dy = top + (height - top - bottom - (y1 - y0) * k) / 2 - y0 * k;
  for (const s of stars) (s.x = s.x * k + dx), (s.y = s.y * k + dy), (s.r = Math.max(3, s.r * k));
  for (const l of labels) (l.x = l.x * k + dx), (l.y = l.y * k + dy);
}
