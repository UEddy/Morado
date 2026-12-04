// Share image for a persona page, drawn from the same four symbols: its star sized by its real share of
// volume, standing on the horizon, with its ENS name. Read live from ENS like the page itself.
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { persona } from "../../../../lib/ens";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A Morado persona and its ENS name";

const C = { night: "#07070C", starlight: "#E9ECF5", muted: "#9A9DB0", morado: "#A97EFF", horizon: "#62647A" };

export default async function Image({ params }) {
  const { m, label } = await params;
  const [p, sans, mono] = await Promise.all([persona(m, label), readFile(join(process.cwd(), "assets/Geist-Regular.ttf")), readFile(join(process.cwd(), "assets/GeistMono-Regular.ttf"))]);
  const name = `${label}.${m}.morado.eth`;
  const share = p.ok && p.found ? p.share : null;
  const r = share === null ? 40 : Math.max(10, Math.round(150 * Math.sqrt(share)));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", background: C.night, display: "flex", flexDirection: "column", padding: "64px 72px", fontFamily: "Geist" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, color: C.starlight, fontSize: 30 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 36 }}>
            <div style={{ width: 16, height: 16, borderRadius: 8, background: C.morado }} />
            <div style={{ width: 34, height: 4, borderRadius: 2, background: C.starlight, marginTop: 4 }} />
          </div>
          Morado
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 760 }}>
            <div style={{ fontFamily: "Geist Mono", fontSize: 44, color: C.starlight, letterSpacing: -1 }}>{name}</div>
            <div style={{ fontSize: 26, color: C.muted, marginTop: 20 }}>
              {share === null ? "A trader group in Morado's twin" : `${p.volumeShare} of ${m.toUpperCase()} volume${p.stats.wallets ? `, ${p.stats.wallets.toLocaleString("en-US")} wallets` : ""}`}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 340 }}>
            <div style={{ width: r * 2, height: r * 2, borderRadius: r, background: C.starlight }} />
          </div>
        </div>
        <div style={{ width: "100%", height: 2, background: C.horizon, marginTop: 28 }} />
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 18, fontSize: 20, color: C.muted, fontFamily: "Geist Mono" }}>
          <span>resolved from ENS on Sepolia</span>
          <span>forecasts sealed on Hedera</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: sans, weight: 400, style: "normal" },
        { name: "Geist Mono", data: mono, weight: 400, style: "normal" },
      ],
    },
  );
}
