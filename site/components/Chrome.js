// The header and footer every page shares.
import ThemeToggle from "./ThemeToggle";
import { hashscanTopic, TOPIC_ID } from "../lib/record";
import { etherscan } from "../lib/sepolia";
import { HOOK } from "../lib/hook";

const NAV = [
  ["/ask", "Ask"],
  ["/record", "Record"],
  ["/personas", "Personas"],
  ["/how", "How"],
  ["/status", "Status"],
];

export function Header({ recordOk = true, here }) {
  return (
    <header className="bar">
      <a href="/" className="mark" aria-label="Morado home">
        <img className="logo-dark" src="/logo.svg" alt="Morado" width={92} height={28} />
        <img className="logo-light" src="/logo-light.svg" alt="" aria-hidden="true" width={92} height={28} />
      </a>
      <nav className="nav" aria-label="Pages">
        {NAV.map(([href, label]) => (
          <a key={href} href={href} aria-current={here === href ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <a className={`live${recordOk ? " ok" : ""}`} href={hashscanTopic()} target="_blank" rel="noreferrer">
        <span className="dot" />
        {recordOk ? (
          <>
            <span className="live-label">Hedera topic </span>
            <span className="num">{TOPIC_ID}</span>
          </>
        ) : (
          "Mirror node did not answer"
        )}
      </a>
      <ThemeToggle />
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="foot-cols">
        <div>
          <span className="foot-h">Morado</span>
          <a href="/market/eth">ETH/USDC market</a>
          <a href="/market/hbar">HBAR/USDC market</a>
          <a href="/ask">Ask the twin</a>
          <a href="/record">Record</a>
          <a href="/personas">Personas</a>
          <a href="/how">How it works</a>
          <a href="/made">How it's made</a>
          <a href="/status">Status</a>
        </div>
        <div>
          <span className="foot-h">Proof</span>
          <a href={hashscanTopic()} target="_blank" rel="noreferrer">
            HCS topic{" "}
            <span className="num">{TOPIC_ID}</span>
          </a>
          <a href={etherscan("address", HOOK.address)} target="_blank" rel="noreferrer">
            MoradoFeeHook on Sepolia
          </a>
          <a href="https://sepolia.app.ens.domains/morado.eth" target="_blank" rel="noreferrer">
            morado.eth on Sepolia ENS
          </a>
          <a href="https://github.com/UEddy/Morado" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </div>
      </div>
      <p className="foot-note">Not financial advice. Forecasts can be wrong, and the record shows when.</p>
    </footer>
  );
}
