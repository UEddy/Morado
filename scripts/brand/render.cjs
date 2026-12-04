// Renders the brand PNGs with the real fonts: the OG image (1200x630), app icons and favicon sizes.
// Usage: node scripts/brand/render.cjs   (after node scripts/brand/build.mjs)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..", "..");
const t = JSON.parse(fs.readFileSync(path.join(root, "design-system/tokens.json"), "utf8")).color;
const crowd = JSON.parse(fs.readFileSync(path.join(root, "site/app/crowd.json"), "utf8")).markets;
const fonts = path.join(root, "site/node_modules");
const fr = `file://${fonts}/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2`;
const gs = `file://${fonts}/geist/dist/fonts/geist-sans/Geist-Regular.woff2`;
const gm = `file://${fonts}/geist/dist/fonts/geist-mono/GeistMono-Regular.woff2`;
const fmt = (n) => n.toLocaleString("en-US");

const og = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:F;src:url(${fr})} @font-face{font-family:G;src:url(${gs})} @font-face{font-family:M;src:url(${gm})}
body{margin:0;width:1200px;height:630px;position:relative;background:${t.night};overflow:hidden}
.art{position:absolute;inset:0}
.beyond{position:absolute;left:856px;top:170px;width:290px}
h1{font:330 46px/1.04 F;font-variation-settings:"SOFT" 50,"opsz" 144;letter-spacing:-.02em;color:${t.starlight};margin:0}
p{font:17px/1.45 G;color:${t.muted};margin:22px 0 0} .n{font-family:M;font-variant-numeric:tabular-nums;color:${t.starlight}}
.seal{display:flex;align-items:center;gap:10px;margin-top:22px;font:16px G;color:${t.morado}} .seal i{width:10px;height:10px;border-radius:50%;background:${t.morado};box-shadow:0 0 12px ${t.morado}}
</style></head><body><img class="art" src="file://${root}/brand/og-art.svg">
<div class="beyond"><h1>Ask the crowd before the market moves.</h1>
<p><span class="n">${fmt(crowd.eth.summary.wallets + crowd.hbar.summary.wallets)}</span> real wallets, <span class="n">${crowd.eth.personas.length + crowd.hbar.personas.length}</span> trader groups, a forecast every <span class="n">6</span> hours.</p>
<div class="seal"><i></i>Sealed on Hedera before it happens</div></div></body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  fs.writeFileSync(path.join(root, "brand/og.html"), og);
  await p.goto(`file://${root}/brand/og.html`);
  await p.waitForTimeout(400);
  await p.screenshot({ path: path.join(root, "site/app/opengraph-image.png") });
  fs.copyFileSync(path.join(root, "site/app/opengraph-image.png"), path.join(root, "site/app/twitter-image.png"));
  fs.copyFileSync(path.join(root, "site/app/opengraph-image.png"), path.join(root, "brand/og.png"));
  fs.unlinkSync(path.join(root, "brand/og.html"));
  const icon = fs.readFileSync(path.join(root, "brand/icon.svg"), "utf8");
  const fav = fs.readFileSync(path.join(root, "site/app/icon.svg"), "utf8");
  const shot = async (svg, size, out) => {
    const q = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await q.setContent(`<body style="margin:0">${svg.replace(/width="\d+" height="\d+"/, "").replace("<svg ", `<svg width="${size}" height="${size}" `)}</body>`);
    await q.screenshot({ path: out, omitBackground: true });
    await q.close();
  };
  await shot(icon, 180, path.join(root, "site/app/apple-icon.png"));
  await shot(icon, 192, path.join(root, "site/public/icon-192.png"));
  await shot(icon, 512, path.join(root, "site/public/icon-512.png"));
  for (const s of [16, 32, 48]) await shot(fav, s, path.join(root, `brand/favicon-${s}.png`));
  await b.close();
  console.log("rendered");
})();
