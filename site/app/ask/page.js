import crowd from "../crowd.json";
import presets from "./presets.json";
import coming from "../../../twin/preset-list.json";
import AskTwin from "../../components/AskTwin";
import { Header, Footer } from "../../components/Chrome";
import { ASK, hashscanAsk, presetSeals, readAsk } from "../../../ledger/ask.mjs";

export const dynamic = "force-dynamic";

// Each preset's seal on the Ask topic, read live from the mirror node. Missing seals show as not sealed.
async function sealed(list) {
  let seals = {};
  if (ASK.topic && list.generatedAt) {
    try {
      seals = presetSeals(await readAsk(), list.generatedAt);
    } catch {}
  }
  return list.presets.map((p) => ({ ...p, seal: seals[p.id] ? { sealed: true, seq: seals[p.id].seq, url: hashscanAsk(seals[p.id].seq) } : { sealed: false, reason: "offline" } }));
}

export const metadata = { title: "Ask the twin, Morado" };

export default async function AskPage({ searchParams }) {
  const q = await searchParams;
  const list = await sealed(presets);
  const markets = Object.fromEntries(Object.entries(crowd.markets).map(([k, m]) => [k, { name: m.name, summary: m.summary, personas: m.personas.map(({ id, label, volumeShare, stats, kind }) => ({ id, label, volumeShare, stats, kind })) }]));
  return (
    <main>
      <div className="wrap">
        <Header here="/ask" />
        <section className="ask-head">
          <h1 className="h2">Ask the twin.</h1>
          <p className="sub">
            Describe what happens next. Every trader group in the market answers how it would trade over the next{" "}
            <span className="num">6</span> hours, in its own words, and the twin turns their answers into a call.
          </p>
        </section>
      </div>
      <AskTwin markets={markets} presets={list} coming={coming} initialMarket={markets[q.market] ? q.market : "eth"} focus={typeof q.persona === "string" ? q.persona : null} askTopic={ASK.topic} />
      <div className="wrap">
        <Footer />
      </div>
    </main>
  );
}
