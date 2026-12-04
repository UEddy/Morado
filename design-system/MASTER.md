# Morado design system: MASTER

Source of truth for every screen, share image and video title card. It is plan section 11 (docs/PLAN.md), made concrete. Structure, checks and anti-patterns come from UI UX Pro Max (nextlevelbuilder/ui-ux-pro-max-skill, `search.py --design-system --persist -p Morado`); its suggested palette and fonts (gold primary, Orbitron, JetBrains Mono) are overridden here, as section 11 requires. Page files in `design-system/pages/` may only narrow these rules, never loosen them.

Tokens live in `design-system/tokens.json`. `node scripts/design-tokens.mjs` writes `site/app/tokens.css` from it and CI fails if the CSS is stale or any declared text pair is below WCAG AA.

## 1. The bar

A product Electric Capital, a16z crypto or Multicoin Capital would back on sight: a well-funded startup's product on day one, with Morado purple as its signature. Restraint, precision and real data carry it. If a screen could belong to any other crypto app, it is not done.

## 2. Where the ideas come from (steal the thinking, never the look)

- **The cosmos.** The crowd is a night sky. Every persona is a star sized by its real share of volume. Groups that trade alike form constellations, each carrying its ENS name. Morado is a place you look into, not a dashboard.
- **A24 films.** Stillness and atmosphere. Let the sky hold. One number carries a screen. Empty space stays empty.
- **Saul Bass.** The story told with a few flat shapes. The problem is one flat line (the chart every agent reads); the shift is that line breaking apart into stars.

## 3. The four symbols (the identity without the logo)

| # | Symbol | Meaning | How it is drawn |
|---|---|---|---|
| 1 | The star | One persona | A point of light: a solid core plus a soft halo. Radius proportional to the square root of its share (volume by default, wallets on request), never below 4 px. Buyers: Morado light, halo grows with intensity. Sellers: seller grey, core fades with intensity. Holders: holder dim. |
| 2 | The constellation line | Groups that trade alike | Thin straight strokes (1 px, `line-constellation`, 40% opacity) joining stars of the same behaviour family (dip buyers, rally sellers, balanced, automated, occasional). Labelled with the family or ENS name in Geist 11 px, `text-muted`. Never curved, never glowing. |
| 3 | The horizon | The 6-hour forecast window | One full-width 1 px line (`line-horizon`). The past sits below or left of it, the future beyond it. The forecast appears beyond the horizon only once it is committed. The window times are printed on it in Geist Mono. |
| 4 | Morado light | The twin's answer, sealed | `morado` (#A97EFF). Used only for a buying answer, the forecast once committed on Hedera, and the single primary action ("Ask the twin"). Never decoration, never a background wash, never a gradient. |

Rule: any screenshot, video frame or share image with the logo cropped out must still read as Morado from these four alone. Checked on every section screenshot before M3 passes.

## 4. Colour

| Token | Hex | Role |
|---|---|---|
| `night` | `#07070C` | Ground of every screen (dark theme, the default) |
| `night-raised` | `#0E0D16` | The only raised surface (panels, inputs); no cards with shadows |
| `line` | `#1E1C29` | Rules and dividers |
| `line-horizon` | `#62647A` | The horizon line (3:1 or more against `night`, it carries meaning) |
| `line-constellation` | `#9A9DB0` | Constellation strokes (drawn at 40% opacity) |
| `starlight` | `#E9ECF5` | Primary text, cool white |
| `muted` | `#9A9DB0` | Secondary text |
| `faint` | `#5C5E6E` | Non-text marks only (ticks, axis labels drawn as graphics); never body text |
| `morado` | `#A97EFF` | Morado light (see symbol 4) |
| `seller` | `#8F96A6` | Sellers: a cool grey |
| `holder` | `#3F4150` | Holders: dim |

### Light theme

Eddy asked for a light mode with a toggle (Dec 4). Same token names, same rules; only the values change. The site follows the visitor's system setting until they press the toggle in the header (sun to go light, crescent to go dark, 44 px target); the choice is stored in `localStorage` and applied before first paint. Share images, the favicon, app icons and the ENS avatar stay dark.

| Token | Light hex | Note |
|---|---|---|
| `night` | `#F4F4F7` | Ground: a cool paper, never pure white |
| `night-raised` | `#FFFFFF` | Raised surface |
| `line` | `#E1E0EA` | Rules |
| `line-horizon` | `#80829A` | 3.43 against `night` |
| `line-constellation` | `#5E6174` | At 40% opacity |
| `starlight` | `#0E0D16` | Primary text (ink) |
| `muted` | `#55576A` | Secondary text |
| `faint` | `#838597` | Non-text marks only |
| `morado` | `#6B3BDF` | Morado light at dawn: deeper so it holds AA on a light ground (A97EFF is only 2.95 on white) |
| `seller` | `#666C7C` | |
| `holder` | `#C2C4CF` | Dim on light means pale |

WCAG AA, light theme (against `night` / `night-raised`): starlight 17.6 / 19.3; muted 6.5 / 7.1; morado 5.8 / 6.3; seller 4.8 / 5.3; `night` text on a `morado` button 5.8; faint 3.3; line-horizon 3.4. CI checks both themes from `design-system/tokens.json` (`color` is dark, `light` is light) and fails if either misses a pair or a token.

The sky canvas reads its colours from the active theme's tokens and recolours in place when the theme changes; the sequence is not replayed.

WCAG AA (dark theme), checked in CI (ratio against `night` / `night-raised`): starlight 17.0 / 16.4; muted 7.5 / 7.2; morado 6.8 / 6.5; seller 6.8 / 6.5; `night` text on a `morado` button 6.8. `faint` is 3.1 (allowed for non-text graphics only, never text).

Forbidden: any second accent, red/green for direction (direction is purple vs grey vs dim), gradients of any kind, glassmorphism, coloured shadows, glowing cards. The only glow on a screen is a buying star's halo.

## 5. Type

| Use | Face | Settings |
|---|---|---|
| Headlines, the one big number's words | Fraunces (variable, self-hosted via @fontsource-variable/fraunces) | weight 300 to 400, `opsz` 144 for display, `SOFT` 50, tracking -0.02em |
| Interface, body | Geist (package `geist`) | 15 px base, 1.55 line height |
| Numbers in tables and facts lists, addresses, hashes, times, sequence numbers | Geist Mono | `font-variant-numeric: tabular-nums` always |
| Numbers inside a sentence or headline | Geist (or the headline's face) with `tabular-nums` | A monospace comma takes a full cell and reads as a gap ("52 ,533"), so running text never switches to Mono |

Scale (px): 12, 13, 15, 17, 20, 25, 32, 44, 56 (display, clamp on mobile). Headlines in sentence case. Uppercase only for 12 px kickers with 0.08em tracking.

## 6. Space and layout

- Spacing scale (px): 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Sections are separated by 96 to 128 px and a single `line` rule, not by boxes.
- Max content width 1180 px; text measure 60 to 68 characters.
- Mobile first: designed at 375 px, then 768, 1024, 1440. No horizontal scroll at any width. Touch targets at least 44 px.
- No cards with shadows, no rounded panels beyond 2 px radius (controls may be pill-shaped), no stock hero layout (no left text plus right screenshot).

## 7. Motion (only to show something true)

| Moment | What moves | Timing |
|---|---|---|
| First load | The flat line breaks into points that drift into constellations | about 1.8 s, once, then still |
| Ask the twin | Each persona flickers as it answers; buyers brighten purple, sellers dim | follows the answers as they arrive |
| Forecast committed | The answer crosses the horizon and takes its Hedera sequence number | 600 ms after a held beat |
| Score arrives | The past forecast and what actually happened slide together; hit or miss in plain words | 450 ms |
| Tap a persona | Its constellation lifts; its ENS name and records open | 300 ms |
| Routine updates (toggles, hovers) | Colour and opacity only | 150 to 200 ms |

Rules: ease-out only (`cubic-bezier(0.16, 1, 0.3, 1)`), no bounce, nothing loops except a very slow drift of the sky (at most 1 px per second). `prefers-reduced-motion` swaps every animation for its end state. Animations pause when the tab is hidden. 60 fps on a Galaxy S24. Library: `motion` for UI; canvas for the sky.

Silence: before a forecast is revealed the sky holds still for a beat (400 ms). Contrast: the only bright colour on a screen is the twin's answer. Sound: off by default, one toggle; low ambient bed, a soft tick per persona answer, one tone on commit; licence-free and listed in the README.

## 8. Voice

Calm, short, numbers in every sentence. Example: "Dip buyers would step in at -3%. Momentum sellers outnumber them below -5%. Net: sell pressure, high volatility, next 6 hours."

- Banned words: moon, ape, degen, revolutionary, seamless, unleash, game-changing.
- No em dashes or en dashes (CI). Ranges are written "12:00 to 18:00".
- Never call Morado a trading bot, a signal service or a stop-loss agent. It is a twin of the market's traders.
- Every number on screen is read live (mirror node, chain, stored data) or labelled BACKTEST.

## 9. The landing page, top to bottom

1. **Hero:** on wide screens (1100 px and up) the copy on the left and the live sky on the right, so the crowd is the hero's picture; stacked below that. Before (one flat price line, "every trading agent reads this"), shift (the line breaks into the stars of the real crowd), after (the current forecast beyond the horizon with its Hedera sequence number). The one-line promise. Two actions: "Ask the twin" (primary, Morado light, `night` text) and "See the record" (text link with underline).
2. **The problem:** Saul Bass style; one flat line, one sentence.
3. **How it works:** three steps drawn with the four symbols: read the crowd, ask the twin, commit before the outcome.
4. **The live sky:** both markets' crowds, with the current forecast beyond the horizon and its sequence number.
5. **The record:** forecasts against what happened, the backtest beside the baselines, labelled BACKTEST and LIVE.
6. **What it powers:** the Hedera agent's SaucerSwap trades; the Uniswap pool's fee following the forecast.
7. **Every trader has a name:** the ENS constellation; tap a persona to resolve it and question it.
8. **Questions:** five short answers.
9. **Footer:** GitHub, the HCS topic, the contracts, the ENS root, not financial advice.

Each section is composed to stand alone as a screenshot (OG quality).

## 10. Components

- **Primary action:** `morado` fill, `night` text, 44 px tall, pill radius, Geist 15 px weight 500. Hover: lightness only, 150 ms. Focus: 2 px `starlight` outline offset 3 px. One per screen.
- **Secondary action:** `starlight` text with a `faint` underline that turns `starlight` on hover.
- **Segmented control:** text buttons; selected state is `night-raised` with a 1 px `line` ring.
- **Facts list:** label in `muted`, value right-aligned in Geist Mono.
- **Hash and sequence numbers:** Geist Mono, shortened in the middle (`0x1a8e...d1d8`), full value on hover and in the link.
- **States:** every panel designs empty, loading (the sky holds still with a single dim line, no spinners), error (says which source failed and shows nothing stale as if fresh) and stale (shows the age in Geist Mono).

## 11. Anti-patterns (do not use)

- Emojis as icons; icon sets as decoration. Icons only where they carry meaning, drawn as 1.5 px strokes.
- Gradient blobs, glowing cards, glassmorphism, AI purple and pink gradients, neon.
- Stock hero layouts, logo walls, testimonial carousels, feature grids of three cards.
- Layout-shifting hovers; scale transforms on hover.
- Low-contrast text; invisible focus states; missing `cursor: pointer` on clickables.
- Red and green for direction; any second accent.

## 12. Pre-delivery checklist (every page, before M3 passes)

- [ ] Four-symbol rule holds on each section screenshot with the logo cropped.
- [ ] Only Morado light is bright; it marks only buying answers, committed forecasts and the one primary action.
- [ ] Every number tabular (Geist Mono in tables, times and hashes; Geist inside sentences); every number live or labelled BACKTEST.
- [ ] Contrast check green in CI; focus visible; `cursor: pointer` on clickables.
- [ ] `prefers-reduced-motion` gives end states; animations pause when hidden.
- [ ] 375, 768, 1024, 1440 px and Galaxy S24 Chrome checked with screenshots; no horizontal scroll.
- [ ] Empty, loading, error and stale states designed.
- [ ] No em or en dashes; no banned words.

## 13. Brand

The mark is symbol 1 above symbol 3: a star on the horizon line, lit with Morado light. It stands for the whole product (a forecast rising above the horizon) and is drawn only from the four symbols. Approved by Eddy (option B of three); the proof sheet is `brand/candidates/proof.png`.

| Asset | File | Notes |
|---|---|---|
| Mark, full colour | `brand/mark.svg` | Star `morado`, horizon `starlight`, on `night` only |
| Mark, one colour | `brand/mark-mono.svg` | `currentColor`; for print, embossing, single-ink use |
| Logo for the light theme | `brand/logo-light.svg`, `brand/mark-light.svg` | Ink horizon and wordmark, star in the light theme's `morado` |
| Logo (mark + wordmark) | `brand/logo.svg`, `brand/logo-mono.svg` | Wordmark is "Morado" in Fraunces (weight 380, `opsz` 144, `SOFT` 50), outlined to paths so it needs no font |
| App icon | `brand/icon.svg`, `site/app/apple-icon.png` (180), `site/public/icon-192.png`, `icon-512.png` | Mark at 80% on a `night` square |
| Favicon | `site/app/icon.svg`, `site/app/favicon.ico` (16, 32, 48) | Mark filling the square, 10/64 corner radius |
| Open Graph and Twitter image | `site/app/opengraph-image.png`, `twitter-image.png` (1200x630) | The lockup, the real ETH sky and the horizon, the promise and the seal |
| ENS avatar | `brand/avatar.svg`, as a data URI on `morado.eth`, `eth.morado.eth`, `hbar.morado.eth` | Set by `contracts/script/ens/EnsFleet.s.sol` |

Rules:
- Geometry on a 64 unit grid: horizon from x 5.5 to 58.5 at y 47, stroke 7, round caps; star centre (32, 24), radius 13. Never redraw by hand; regenerate with `node scripts/brand/build.mjs` then `node scripts/brand/render.cjs`.
- Clear space: half the mark's height on every side. Minimum size: 16 px for the mark, 20 px tall for the logo.
- The mark's star is the one place Morado light appears outside symbol 4's three uses; it is still never a wash, gradient or glow.
- On a light ground use only the light lockup (or the one-colour mark in ink). Never recolour the star otherwise, add a second colour, outline it, put it on a photographic ground, rotate it, or set the wordmark in another face.
- One mark per screen: the site header carries the logo at 28 px tall, linking home, in the version for the active theme.
