// The live counts for the facts block at the top of README.md and JUDGES.md (lib/facts.mjs), read from the Hedera
// mirror node on each request: an SVG for the README, or JSON with ?format=json. A source that does not answer is
// shown as not answering, never as an old number.
import { NextResponse } from "next/server";
import { MIRROR } from "../../../lib/record";
import { factsSvg, liveFacts } from "../../../../lib/facts.mjs";
import accounts from "../../../../data/persona-accounts.json";

export const dynamic = "force-dynamic";

export async function GET(req) {
  let f = null;
  try {
    f = await liveFacts(MIRROR, accounts);
  } catch {}
  const headers = { "cache-control": "public, max-age=300, s-maxage=300" };
  if (new URL(req.url).searchParams.get("format") === "json")
    return NextResponse.json(f ?? { error: "the Hedera mirror node did not answer" }, { status: f ? 200 : 503, headers });
  return new NextResponse(factsSvg(f), { headers: { ...headers, "content-type": "image/svg+xml; charset=utf-8" } });
}
