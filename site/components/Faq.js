// The landing page's five short answers (plan section 11, item 8).
const pct = (x) => `${(x * 100).toFixed(1)}%`;

export function Faq({ bots }) {
  const qs = [
    [
      "Where does the data come from?",
      <>
        Real swaps from two mainnet pools: Uniswap v3 ETH/USDC <span className="num">0.05%</span> on Ethereum, read through The Graph, and SaucerSwap V2
        WHBAR/USDC <span className="num">0.15%</span> on Hedera, read from the Hedera mirror node. The personas are built from the last <span className="num">60</span>{" "}
        days of those swaps; the code and the data files are in the repository.
      </>,
    ],
    [
      "Why ask a language model at all?",
      <>
        A table of averages can say what a group did last time. It cannot say what that group would do in a situation it has not seen, such as a halt or a sudden
        listing. The backtest answers the question directly: the same groups with no model, acting on their averages, are scored beside the twin as the
        statistics-only baseline. If the model adds nothing, the table shows it.
      </>,
    ],
    [
      "How do I know a forecast was made before the outcome?",
      <>
        Each forecast is a Hedera Consensus Service message with a consensus timestamp set by the network, before its window opens. The persona answers behind it
        are written to the same topic first, and the forecast carries their hash. The score is written after the window closes. Anyone can read the topic on
        HashScan or the mirror node.
      </>,
    ],
    [
      "What does the bots finding mean?",
      <>
        In the HBAR pool, <span className="num">{bots.wallets}</span> automated wallets make <span className="num">{pct(bots.volumeShare)}</span> of the volume. The twin
        weights every group by its real share, so in HBAR it mostly asks what the bots will do. The site shows each crowd by volume and by wallet count so that
        this is plain to see, not hidden in an average.
      </>,
    ],
    [
      "What runs on testnet?",
      <>
        The data and the forecasts come from mainnet. The Hedera agent trades in SaucerSwap&apos;s testnet pool, whose price is far from the market, so its
        results are measured at the mainnet price. The forecast record is on Hedera testnet. The Uniswap v4 hook and its pool, which Morado seeded itself, are on
        Sepolia, and so are the ENS names. No real funds are at risk.
      </>,
    ],
  ];
  return (
    <div className="faq">
      {qs.map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}
