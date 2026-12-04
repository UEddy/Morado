// Draws the Morado mark candidates and lockups as SVG (brand/), from the four symbols:
// the star, the horizon, Morado light (and, in C, one constellation line).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const root = new URL("../../", import.meta.url).pathname;
const tokens = JSON.parse(readFileSync(`${root}design-system/tokens.json`, "utf8")).color;
const W = JSON.parse(readFileSync(`${root}brand/wordmark-path.json`, "utf8"));

// 64 x 64 artboard. color: { line, star, dim } ; one-colour versions pass the same colour for all.
export const MARKS = {
  a: (c) => `<path d="M5.5 32H14M50 32H58.5" stroke="${c.line}" stroke-width="7" stroke-linecap="round"/><circle cx="32" cy="32" r="12.5" fill="${c.star}"/>`,
  b: (c) => `<path d="M5.5 47H58.5" stroke="${c.line}" stroke-width="7" stroke-linecap="round"/><circle cx="32" cy="24" r="13" fill="${c.star}"/>`,
  c: (c) =>
    `<path d="M5.5 41H14M50 41H58.5" stroke="${c.line}" stroke-width="7" stroke-linecap="round"/><path d="M15 15L25 30" stroke="${c.dim}" stroke-width="4" stroke-linecap="round"/><circle cx="13.5" cy="13" r="6" fill="${c.dim}"/><circle cx="32" cy="41" r="12.5" fill="${c.star}"/>`,
};
export const FULL = { line: tokens.starlight, star: tokens.morado, dim: tokens.muted };
export const ONE = (col) => ({ line: col, star: col, dim: col });

export const markSvg = (k, c, size = 64, bg = null) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${bg ? `<rect width="64" height="64" fill="${bg}"/>` : ""}${MARKS[k](c)}</svg>`;

// Wordmark paths at a given cap height, starting at x, baseline y.
export function wordmark(x, baseline, capHeight, fill) {
  const s = capHeight / W.capHeight;
  return `<g fill="${fill}" transform="translate(${x} ${baseline}) scale(${s} ${-s})">${W.glyphs.map((g) => `<path transform="translate(${g.x} 0)" d="${g.d}"/>`).join("")}</g>`;
}
export const wordWidth = (capHeight) => (W.advance * capHeight) / W.capHeight;

// Lockup: mark then wordmark; height = mark size.
export function lockupSvg(k, c, wordFill, h = 64, bg = null) {
  const cap = h * 0.46;
  const gap = h * 0.3;
  const w = h + gap + wordWidth(cap) + 2;
  const base = h * 0.5 + cap * 0.5; // wordmark centred on the mark
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w)}" height="${h}" viewBox="0 0 ${Math.ceil(w)} ${h}">${bg ? `<rect width="100%" height="100%" fill="${bg}"/>` : ""}<g transform="scale(${h / 64})">${MARKS[k](c)}</g>${wordmark(h + gap, base, cap, wordFill)}</svg>`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(`${root}brand/candidates`, { recursive: true });
  for (const k of Object.keys(MARKS)) {
    writeFileSync(`${root}brand/candidates/mark-${k}.svg`, markSvg(k, FULL));
    writeFileSync(`${root}brand/candidates/mark-${k}-mono.svg`, markSvg(k, ONE("#000000")));
    writeFileSync(`${root}brand/candidates/logo-${k}.svg`, lockupSvg(k, FULL, tokens.starlight));
  }
  // Proof sheet: each candidate at 16, 32 and 128 px, the lockup, and the one-colour version on light.
  const row = (k) => `
  <section><h2>${k.toUpperCase()}</h2>
   <div class="sizes">${[16, 32, 128].map((s) => `<figure>${markSvg(k, FULL, s)}<figcaption>${s} px</figcaption></figure>`).join("")}
    <figure class="tab"><span class="fav">${markSvg(k, FULL, 16, tokens.night)}</span><span>Morado</span><figcaption>browser tab, 16 px</figcaption></figure></div>
   <div class="lock">${lockupSvg(k, FULL, tokens.starlight, 72)}</div>
   <div class="lock light">${lockupSvg(k, ONE("#07070C"), "#07070C", 56)} ${markSvg(k, ONE("#07070C"), 32)} ${markSvg(k, ONE("#07070C"), 16)}<figcaption>one colour</figcaption></div>
  </section>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;background:${tokens.night};color:${tokens.muted};font:13px system-ui;padding:40px 56px}
  h1{color:${tokens.starlight};font:400 22px Georgia;margin:0 0 6px} p{margin:0 0 28px}
  section{display:grid;grid-template-columns:40px 1fr;gap:10px 28px;align-items:center;border-top:1px solid ${tokens.line};padding:26px 0}
  h2{grid-row:span 3;color:${tokens.starlight};font:500 18px system-ui;margin:0}
  .sizes{display:flex;gap:40px;align-items:flex-end} figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:8px}
  .tab{flex-direction:row;gap:8px;background:#1b1a24;padding:7px 12px;border-radius:8px 8px 0 0;color:${tokens.starlight};align-self:center}
  .tab figcaption{display:none} .fav svg{display:block}
  .lock{display:flex;align-items:center;gap:24px}
  .light{background:#F3F2F7;padding:14px 18px;border-radius:2px;width:max-content;color:#4a4a55}
  </style></head><body><h1>Morado mark: candidates</h1><p>Each at 16, 32 and 128 px, in a browser tab, as the full lockup with the wordmark, and in one colour.</p>${Object.keys(MARKS).map(row).join("")}</body></html>`;
  writeFileSync(`${root}brand/candidates/proof.html`, html);
  console.log("written brand/candidates");
}
