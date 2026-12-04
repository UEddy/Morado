// The ENS constellation: morado.eth, its market names and every persona name under them, as resolved live.

export const ensApp = (name) => `https://sepolia.app.ens.domains/${name}`;

export function EnsTree({ fleet, limit = 6 }) {
  if (!fleet.ok) return <p className="state">Sepolia did not answer ({fleet.error}), so the names are not listed rather than listed from memory.</p>;
  return (
    <div className="ens">
      <div className="ens-root">
        <a className="num" href={ensApp("morado.eth")} target="_blank" rel="noreferrer">
          morado.eth
        </a>
        <span className="muted num">
          resolved at Sepolia block {fleet.block.toLocaleString("en-US")}
        </span>
      </div>
      <div className="ens-markets">
        {Object.entries(fleet.markets).map(([m, v]) => (
          <div key={m} className="ens-market">
            <div className="ens-name">
              <i className="ens-line" aria-hidden="true" />
              <a className="num" href={`/market/${m}`}>
                {v.name}
              </a>
              <span className="muted">
                <span className="num">{v.personas.length}</span> persona names
              </span>
            </div>
            {v.latest && (
              <div className="ens-record">
                <span className="muted">latest-forecast</span>{" "}
                <code className="num">{JSON.stringify({ seq: v.latest.seq, direction: v.latest.direction, band: v.latest.band })}</code>
                <span className="muted"> written by the forecaster key, the only record it may set</span>
              </div>
            )}
            <ul>
              {v.personas.slice(0, limit).map((p) => (
                <li key={p.label}>
                  <a className="num" href={`/personas/${m}/${p.label}`}>
                    {p.name}
                  </a>
                  <span className="num muted">{p.volumeShare}</span>
                </li>
              ))}
              {v.personas.length > limit && (
                <li>
                  <a href="/personas" className="muted">
                    and <span className="num">{v.personas.length - limit}</span> more
                  </a>
                </li>
              )}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
