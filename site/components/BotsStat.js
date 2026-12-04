// The HBAR market's headline fact, from the persona data: the automated wallets and their share of volume.
export function BotsStat({ bots, wallets, days, className = "" }) {
  return (
    <p className={`bots-stat ${className}`}>
      <span className="bots-big">
        <span className="num">{bots.wallets}</span> bots carry <span className="num">{Math.round(bots.volumeShare * 100)}%</span> of HBAR volume.
      </span>
      <span className="bots-sub">
        {bots.wallets} of {wallets.toLocaleString("en-US")} wallets on SaucerSwap, over the last {days} days.
      </span>
    </p>
  );
}
