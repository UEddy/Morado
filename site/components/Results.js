// The record, honestly: LIVE scores from HCS and the BACKTEST, each always beside the simple baselines.
const frac = ({ hits, n }) => (n ? `${Math.round((100 * hits) / n)}%` : "none");
const of = ({ hits, n }) => (n ? `${hits} of ${n}` : "");

function Cell({ v }) {
  return (
    <td>
      <span className="num big">{frac(v)}</span>
      <span className="num of">{of(v)}</span>
      {v.ci95 && <span className="num of ci">95% CI {v.ci95[0]} to {v.ci95[1]}%</span>}
    </td>
  );
}

export function LiveTable({ name, t, firstScoreAt }) {
  const rows = [
    ["Morado's twin", t.twin, true],
    ["Persistence", t.persistence],
    ["Momentum", t.momentum],
  ];
  return (
    <div className="rt">
      <div className="rt-head">
        <span className="tag tag-live">LIVE</span>
        <b>{name}</b>
        <span className="num muted">
          {t.scored} of {t.forecasts} forecasts scored
        </span>
      </div>
      {t.scored === 0 ? (
        <p className="state">
          No window has closed yet. The first score is written to Hedera at <span className="num">{firstScoreAt}</span> UTC, with persistence and momentum
          scored on the same window.
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Method</th>
              <th>Direction</th>
              <th>Volatility band</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([n, v, twin]) => (
              <tr key={n} className={twin ? "twin" : ""}>
                <th>{n}</th>
                <Cell v={{ hits: v.direction, n: v.n }} />
                <Cell v={{ hits: v.band, n: v.n }} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function BacktestTable({ m }) {
  const done = m.twinAnsweredTest;
  return (
    <div className="rt">
      <div className="rt-head">
        <span className="tag">BACKTEST</span>
        <b>{m.name.split(",")[0]}</b>
        {m.complete ? <span className="num muted">{m.sampled} sampled test windows</span> : <span className="tag partial">PARTIAL</span>}
      </div>
      {!m.complete && (
        <p className="state">
          The twin has answered <span className="num">{done}</span> of <span className="num">{m.sampled}</span> sampled test windows so far; the rest run in the
          Saturday and Sunday batches within the free model quota. Until then every method is scored on the same <span className="num">{done}</span> windows,
          which is too few to judge.
        </p>
      )}
      {m.complete && (
        <p className="state">
          Every method is scored on the same <span className="num">{m.sampled}</span> sampled test windows ({m.sampledLargest} largest moves, the rest random), never seen while building. Intervals are 95% Wilson score intervals; three classes each, so chance is about 33%.
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Method</th>
            <th>Direction</th>
            <th>Volatility band</th>
            <th className="wide">Direction, all {m.testWindows} test windows</th>
          </tr>
        </thead>
        <tbody>
          {m.methods.map((x, i) => (
            <tr key={x.name} className={i === 0 ? "twin" : ""}>
              <th>{x.name}</th>
              <Cell v={x.sameWindows.direction} />
              <Cell v={x.sameWindows.band} />
              <td className="wide">{x.allTest ? <span className="num">{frac(x.allTest.direction)}{x.allTest.direction.ci95 ? ` (${x.allTest.direction.ci95[0]} to ${x.allTest.direction.ci95[1]}%)` : ""}</span> : <span className="muted">model not run on every window</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
