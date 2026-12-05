// Notes on specific HCS messages that the record itself cannot carry (HCS messages cannot be edited). Each one is
// keyed by the message's topic and sequence number and shown next to it on the site.
export const BUG_NOTES = {
  "0.0.11726504:28": {
    forecast: 25,
    note: "a bug, not a policy call: the swap's minimum output was rounded down to just under the 1% slippage limit, so the agent's own slippage policy refused it. Fixed Dec 5 (5ba7ebb)",
  },
};
export const bugNote = (topic, seq) => BUG_NOTES[`${topic}:${Number(seq)}`]?.note ?? null;
