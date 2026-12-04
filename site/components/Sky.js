"use client";
// The hero sky. Before: the pool's real price line, the chart every agent reads. The shift: the line
// breaks into the crowd's stars, which drift into constellations (about 1.8 s, once). After: each star
// takes its committed answer and the forecast crosses the horizon with its Hedera sequence number.
import { useEffect, useMemo, useRef, useState } from "react";
import { placeStars } from "../lib/sky";

const DRAW = 520; // the line draws
const SHIFT = 1300; // the line breaks and stars drift into place (total about 1.8 s)
const HOLD = 400; // silence before the forecast
const FIELD = 0.6; // share of the width the star field takes on wide layouts; the forecast sits beyond it
const ease = (t) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
// Canvas colours come from the active theme's tokens (tokens.css), re-read whenever the theme changes.
const KEYS = ["starlight", "morado", "seller", "holder", "muted", "line-horizon"];
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.trim().slice(i, i + 2), 16));
const readPalette = () => {
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries(KEYS.map((k) => [k, hexRgb(cs.getPropertyValue(`--${k}`))]));
};
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function look(answer) {
  if (!answer) return { c: "holder", core: 0.9, halo: 0 };
  if (answer.action === "buy") return { c: "morado", core: 0.55 + 0.45 * answer.intensity, halo: 0.15 + 0.45 * answer.intensity };
  if (answer.action === "sell") return { c: "seller", core: 0.85 - 0.4 * answer.intensity, halo: 0 };
  return { c: "holder", core: 1, halo: 0 };
}

export default function Sky({ market, answers, prices, onSettled, children, marketKey }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const [size, setSize] = useState(null);
  const [hover, setHover] = useState(null);
  const [phase, setPhase] = useState("before");
  const reduced = useRef(false);
  const hoverRef = useRef(null);
  const phaseRef = useRef("before");
  const palRef = useRef(null);
  const redraw = useRef(null);
  hoverRef.current = hover;

  useEffect(() => {
    palRef.current = readPalette();
    // Theme switches recolour the sky in place; the sequence is not replayed.
    const update = () => {
      palRef.current = readPalette();
      redraw.current?.();
    };
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", update);
    return () => (mo.disconnect(), mq.removeEventListener("change", update));
  }, []);

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const narrow = size && size.w < 600;
  const field = size && (narrow ? { w: size.w, h: size.h * 0.56 } : { w: size.w * FIELD, h: size.h });
  const sky = useMemo(() => (field ? placeStars(market.personas, field.w, field.h, "volume", { top: narrow ? 60 : 30 }) : null), [market, field?.w, field?.h, narrow]);

  useEffect(() => {
    if (!sky) return;
    const cv = canvas.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = size.w * dpr;
    cv.height = size.h * dpr;
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // The before line, scaled into the star field.
    const ps = prices ?? [];
    const lo = Math.min(...ps.map((p) => p.p)), hi = Math.max(...ps.map((p) => p.p));
    const line = ps.map((p, i) => ({ x: field.w * (0.03 + (0.94 * i) / Math.max(ps.length - 1, 1)), y: field.h * (0.62 - 0.24 * ((p.p - lo) / (hi - lo || 1))) }));
    const along = (u) => {
      if (line.length < 2) return { x: field.w * u, y: field.h * 0.5 };
      const f = u * (line.length - 1), i = Math.min(Math.floor(f), line.length - 2), k = f - i;
      return { x: line[i].x + (line[i + 1].x - line[i].x) * k, y: line[i].y + (line[i + 1].y - line[i].y) * k };
    };
    const stars = sky.stars.map((s, i) => ({ ...s, from: along((i + 0.5) / sky.stars.length), phase: i * 1.7, look: look(answers?.[s.id]) }));
    const byId = Object.fromEntries(stars.map((s) => [s.id, s]));

    let start = null, raf = 0, settledSent = false;
    const total = DRAW + SHIFT;
    const frame = (now) => {
      if (start === null) start = now;
      const t = reduced.current ? total + HOLD + 1 : now - start;
      const C = palRef.current ?? readPalette();
      ctx.clearRect(0, 0, size.w, size.h);

      // Horizon: one line; the future sits beyond it.
      ctx.strokeStyle = rgba(C["line-horizon"], 1);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (narrow) (ctx.moveTo(0, field.h + 0.5), ctx.lineTo(size.w, field.h + 0.5));
      else (ctx.moveTo(field.w + 0.5, size.h * 0.08), ctx.lineTo(field.w + 0.5, size.h * 0.92));
      ctx.stroke();

      // Before: the flat line draws, then breaks.
      const drawn = ease(t / DRAW);
      const breakT = ease((t - DRAW) / SHIFT);
      if (line.length > 1 && breakT < 1) {
        ctx.strokeStyle = rgba(C.starlight, 0.85 * (1 - breakT));
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const n = Math.max(2, Math.ceil(drawn * line.length));
        line.slice(0, n).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      }

      // Constellation strokes fade in as the stars settle.
      const settle = ease((t - DRAW - SHIFT * 0.7) / (SHIFT * 0.3));
      const drift = (s) => (reduced.current || t < total ? 0 : Math.sin((t - total) / 2600 + s.phase) * 0.9);
      const at = (s) => ({ x: s.from.x + (s.x - s.from.x) * breakT + drift(s), y: s.from.y + (s.y - s.from.y) * breakT + drift({ phase: s.phase + 1 }) });
      if (settle > 0) {
        ctx.strokeStyle = rgba(C.muted, 0.4 * settle);
        ctx.lineWidth = 1;
        for (const [a, b] of sky.lines) {
          const p = at(byId[a]), q = at(byId[b]);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
        }
        ctx.fillStyle = rgba(C.muted, settle);
        ctx.font = "11px var(--font-geist-sans), system-ui, sans-serif";
        for (const l of sky.labels) ctx.fillText(`${l.name}  ${l.count}`, Math.max(4, l.x), Math.max(12, l.y));
      }

      // Stars: starlight while breaking out of the line, then their committed answer.
      for (const s of stars) {
        const p = at(s);
        const r = 1.5 + (s.r - 1.5) * breakT;
        const c = mix(C.starlight, C[s.look.c], settle);
        const core = (t < DRAW ? 0 : 0.9) * (1 - settle) + s.look.core * settle;
        if (s.look.halo > 0 && settle > 0) {
          const hr = Math.min(r * 2.4, r + 36);
          const g = ctx.createRadialGradient(p.x, p.y, r * 0.6, p.x, p.y, hr);
          g.addColorStop(0, rgba(c, s.look.halo * settle));
          g.addColorStop(1, rgba(c, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, hr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = rgba(c, core);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        if (hoverRef.current === s.id) {
          ctx.strokeStyle = rgba(C.starlight, 0.9);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      const ph = t < DRAW * 0.9 ? "before" : t < total ? "shift" : "after";
      if (ph !== phaseRef.current) setPhase((phaseRef.current = ph));
      if (!settledSent && t >= total + HOLD) {
        settledSent = true;
        onSettled?.();
      }
      // Keep drawing only for the slow drift, and never while the tab is hidden.
      if (!reduced.current && !document.hidden) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // Reduced motion draws one frame only, so a theme change asks for a fresh one.
    redraw.current = () => reduced.current && requestAnimationFrame(frame);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", vis);
    return () => (cancelAnimationFrame(raf), document.removeEventListener("visibilitychange", vis));
  }, [sky, answers, prices]);

  const onMove = (e) => {
    if (!sky) return;
    const b = canvas.current.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    const hit = sky.stars.find((s) => Math.hypot(s.x - x, s.y - y) <= Math.max(s.r, 10));
    setHover(hit?.id ?? null);
  };
  // Tapping a star opens its ENS name's page: on a mouse the first click does, on touch the second tap
  // (the first shows the name).
  const onTap = (e) => {
    if (!sky) return;
    const b = canvas.current.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    const hit = sky.stars.find((s) => Math.hypot(s.x - x, s.y - y) <= Math.max(s.r, 10));
    if (hit && marketKey && hit.id === hoverRef.current) {
      const p = market.personas.find((q) => q.id === hit.id);
      window.location.href = `/personas/${marketKey}/${p.label}`;
    } else setHover(hit?.id ?? null);
  };
  const hovered = hover && market.personas.find((p) => p.id === hover);
  const hs = hover && sky?.stars.find((s) => s.id === hover);
  const ha = hover && answers?.[hover];

  return (
    <div className="sky" ref={wrap} data-phase={phase} data-narrow={narrow ? "1" : "0"} style={field ? { "--field-h": `${field.h}px` } : undefined}>
      <canvas ref={canvas} style={{ width: "100%", height: "100%", cursor: hover && marketKey ? "pointer" : "default" }} onMouseMove={onMove} onMouseLeave={() => setHover(null)} onClick={onTap} aria-hidden="true" />
      <p className="sky-caption before" aria-hidden={phase !== "before"}>
        Every trading agent reads this line.
      </p>
      <p className="sky-caption shift" aria-hidden={phase === "before"}>
        <span className="num">{market.summary.wallets.toLocaleString("en-US")}</span> wallets behind it, in <span className="num">{market.personas.length}</span> groups
      </p>
      {hovered && hs && (
        <div className="star-tip" style={{ left: Math.min(hs.x + hs.r + 12, (field?.w ?? 0) - 200), top: Math.max(hs.y - 18, 4) }}>
          <b>{hovered.label}</b>
          {marketKey && (
            <span className="num tip-ens">
              {hovered.label}.{marketKey}.morado.eth
            </span>
          )}
          <span className="num">{(hovered.volumeShare * 100).toFixed(hovered.volumeShare >= 0.1 ? 1 : 2)}% of volume</span>
          {ha && (
            <span>
              <span className={`act ${ha.action}`}>{ha.action}</span> <span className="num">{ha.intensity.toFixed(2)}</span>
            </span>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
