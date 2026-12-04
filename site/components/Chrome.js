// The header and footer every page shares.
import ThemeToggle from "./ThemeToggle";
import { hashscanTopic, TOPIC_ID } from "../lib/record";

export function Header({ recordOk = true }) {
  return (
    <header className="bar">
      <a href="/" className="mark" aria-label="Morado home">
        <img className="logo-dark" src="/logo.svg" alt="Morado" width={92} height={28} />
        <img className="logo-light" src="/logo-light.svg" alt="" aria-hidden="true" width={92} height={28} />
      </a>
      <nav className="nav">
        <a href="/#problem">Why</a>
        <a href="/record">Record</a>
        <a href="/personas">Personas</a>
        <a href="/how">How</a>
      </nav>
      <span className={`live${recordOk ? " ok" : ""}`}>
        <span className="dot" />
        {recordOk ? (
          <>
            <span className="live-label">Hedera topic </span>
            <span className="num">{TOPIC_ID}</span>
          </>
        ) : (
          "Mirror node did not answer"
        )}
      </span>
      <ThemeToggle />
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <span>Not financial advice. Forecasts can be wrong, and the record shows when.</span>
      <span className="foot-links">
        <a href={hashscanTopic()}>HCS topic</a>
        <a href="https://github.com/UEddy/Morado">GitHub</a>
      </span>
    </footer>
  );
}
