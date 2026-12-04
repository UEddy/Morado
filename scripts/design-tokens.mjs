// Writes site/app/tokens.css from design-system/tokens.json and checks WCAG AA contrast:
// 4.5:1 for every declared text pair, 3:1 for non-text graphics. With --check, also fails if tokens.css is stale.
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
for (const [pairs, min] of [[tokens.textPairs, 4.5], [tokens.graphicPairs, 3]]) {
  for (const [fg, bg] of pairs) {
    const r = contrast(tokens.color[fg], tokens.color[bg]);
    const ok = r >= min;
    failed ||= !ok;
    console.log(`${ok ? "ok  " : "FAIL"} ${fg} on ${bg}: ${r.toFixed(2)} (min ${min})`);
  }
}

const css = `/* Generated from design-system/tokens.json by scripts/design-tokens.mjs. Do not edit. */\n:root {\n${Object.entries(tokens.color)
  .map(([k, v]) => `  --${k}: ${v};`)
  .join("\n")}\n  --ease: ${tokens.ease};\n}\n`;
const file = `${root}site/app/tokens.css`;
if (process.argv.includes("--check")) {
  if (!existsSync(file) || readFileSync(file, "utf8") !== css) {
    console.log("FAIL site/app/tokens.css is stale: run node scripts/design-tokens.mjs");
    failed = true;
  }
} else writeFileSync(file, css);
if (failed) process.exit(1);
