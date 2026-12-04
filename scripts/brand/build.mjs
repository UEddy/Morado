// Builds every brand asset from the approved mark (B: a star above the horizon, in Morado light).
//   brand/mark.svg, brand/mark-mono.svg, brand/logo.svg, brand/logo-mono.svg, brand/avatar.svg,
//   brand/logo-light.svg, brand/mark-light.svg (light theme)
//   site/app/icon.svg (favicon), brand/og.html (rendered to site/app/opengraph-image.png by scripts/brand/render.cjs)
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { MARKS, FULL, ONE, markSvg, lockupSvg, wordmark, wordWidth } from "./marks.mjs";

const root = new URL("../../", import.meta.url).pathname;
const tokens = JSON.parse(readFileSync(`${root}design-system/tokens.json`, "utf8"));
const t = tokens.color;
const LIGHT = { line: tokens.light.starlight, star: tokens.light.morado, dim: tokens.light.muted };
const K = "b";

writeFileSync(`${root}brand/mark.svg`, markSvg(K, FULL));
writeFileSync(`${root}brand/mark-mono.svg`, markSvg(K, ONE("currentColor")).replace("<svg ", '<svg color="#07070C" '));
writeFileSync(`${root}brand/logo.svg`, lockupSvg(K, FULL, t.starlight));
writeFileSync(`${root}brand/logo-mono.svg`, lockupSvg(K, ONE("currentColor"), "currentColor").replace("<svg ", '<svg color="#07070C" '));
writeFileSync(`${root}site/public/logo.svg`, lockupSvg(K, FULL, t.starlight));
// For the light theme: ink horizon and wordmark, the light theme's deeper Morado for the star.
writeFileSync(`${root}brand/logo-light.svg`, lockupSvg(K, LIGHT, tokens.light.starlight));
writeFileSync(`${root}brand/mark-light.svg`, markSvg(K, LIGHT));
writeFileSync(`${root}site/public/logo-light.svg`, lockupSvg(K, LIGHT, tokens.light.starlight));

// Icon: the mark on the night ground, padded so it survives round and squircle masks.
const icon = (size = 64) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect width="64" height="64" fill="${t.night}"/><g transform="translate(6.4 6.4) scale(0.8)">${MARKS[K](FULL)}</g></svg>`;
// Favicon: no padding, so it reads at 16 px.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="${t.night}"/>${MARKS[K](FULL)}</svg>`;
writeFileSync(`${root}brand/icon.svg`, icon());
writeFileSync(`${root}brand/avatar.svg`, icon(256));
writeFileSync(`${root}site/app/icon.svg`, favicon);

// The ENS avatar as a data URI (ENSIP-12), so it needs no host.
writeFileSync(`${root}brand/avatar.datauri.txt`, `data:image/svg+xml;base64,${Buffer.from(icon(256)).toString("base64")}\n`);

// OG image composition: the same sky as the hero (ETH crowd), the horizon, the lockup and one line.
const crowd = JSON.parse(readFileSync(`${root}site/app/crowd.json`, "utf8"));
const { placeStars } = await import("../../site/lib/sky.js");
const sky = placeStars(crowd.markets.eth.personas, 700, 400);
const byId = Object.fromEntries(sky.stars.map((s) => [s.id, s]));
const famColor = { dip: t.morado, rally: t.seller, twoWay: t.seller, occasional: t.holder, automated: t.morado };
const stars = sky.stars
  .map((s) => `<circle cx="${(s.x + 70).toFixed(1)}" cy="${(s.y + 190).toFixed(1)}" r="${s.r.toFixed(1)}" fill="${famColor[s.family]}"${s.family === "dip" ? ' filter="url(#halo)"' : ""}/>`)
  .join("");
const lines = sky.lines.map(([a, b]) => `<line x1="${byId[a].x + 70}" y1="${byId[a].y + 190}" x2="${byId[b].x + 70}" y2="${byId[b].y + 190}"/>`).join("");
const cap = 30;
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><filter id="halo" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<rect width="1200" height="630" fill="${t.night}"/>
<g transform="translate(70 64) scale(${56 / 64})">${MARKS[K](FULL)}</g>${wordmark(70 + 56 + 18, 64 + 28 + cap / 2, cap, t.starlight)}
<g stroke="${t.muted}" stroke-opacity="0.4" stroke-width="1.5">${lines}</g>${stars}
<line x1="820" y1="110" x2="820" y2="580" stroke="${t["line-horizon"]}" stroke-width="2"/>
</svg>`;
writeFileSync(`${root}brand/og-art.svg`, og);
rmSync(`${root}brand/candidates/proof.html`, { force: true });
console.log("brand assets written");
