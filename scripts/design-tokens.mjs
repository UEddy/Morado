// Writes site/app/tokens.css from design-system/tokens.json and checks WCAG AA contrast in both themes
// (dark: `color`, light: `light`): 4.5:1 for every declared text pair, 3:1 for non-text graphics.
// The light theme applies with data-theme="light" on <html>, or by the system setting when no choice is stored.
// With --check, also fails if tokens.css is stale.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const tokens = JSON.parse(readFileSync(`${root}design-system/tokens.json`, "utf8"));

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

let failed = false;
const themes = { dark: tokens.color, light: tokens.light };
for (const [theme, palette] of Object.entries(themes)) {
  if (Object.keys(palette).join() !== Object.keys(tokens.color).join()) {
    console.log(`FAIL ${theme} theme must define exactly the dark theme's tokens, in order`);
    failed = true;
  }
  for (const [pairs, min] of [[tokens.textPairs, 4.5], [tokens.graphicPairs, 3]]) {
    for (const [fg, bg] of pairs) {
      const r = contrast(palette[fg], palette[bg]);
      const ok = r >= min;
      failed ||= !ok;
      console.log(`${ok ? "ok  " : "FAIL"} ${theme}: ${fg} on ${bg}: ${r.toFixed(2)} (min ${min})`);
    }
  }
}

const vars = (pal, pad) => Object.entries(pal).map(([k, v]) => `${pad}--${k}: ${v};`).join("\n");
const css = `/* Generated from design-system/tokens.json by scripts/design-tokens.mjs. Do not edit. */
:root {
${vars(tokens.color, "  ")}
  --ease: ${tokens.ease};
  color-scheme: dark;
}
:root[data-theme="light"] {
${vars(tokens.light, "  ")}
  color-scheme: light;
}
@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) {
${vars(tokens.light, "    ")}
    color-scheme: light;
  }
}
`;
const file = `${root}site/app/tokens.css`;
if (process.argv.includes("--check")) {
  if (!existsSync(file) || readFileSync(file, "utf8") !== css) {
    console.log("FAIL site/app/tokens.css is stale: run node scripts/design-tokens.mjs");
    failed = true;
  }
} else writeFileSync(file, css);
if (failed) process.exit(1);
