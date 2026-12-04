import { test } from "node:test";
import assert from "node:assert/strict";
import { personaText } from "../lib/persona-text.mjs";

test("merged persona text is valid and applies the reviewed overrides", () => {
  const eth = personaText("eth");
  const hbar = personaText("hbar");
  assert.equal(eth.p01.label, "high-volume-traders");
  assert.equal(eth.p06.label, "balanced-large-traders");
  assert.equal(hbar.p01.label, "automated-traders");
  for (const t of [...Object.values(eth), ...Object.values(hbar)]) assert.doesNotMatch(t.description, /\baverag/i);
});
