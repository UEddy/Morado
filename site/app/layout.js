import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/fraunces/full-italic.css";
import "./tokens.css";
import "./globals.css";

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const description = "A digital twin of two markets' real traders, with every forecast committed on Hedera before its window.";

export const metadata = {
  metadataBase: new URL(host ? `https://${host}` : "http://localhost:3000"),
  title: "Morado",
  description,
  openGraph: { title: "Morado", description, siteName: "Morado", type: "website" },
  twitter: { card: "summary_large_image", title: "Morado", description },
};

export const viewport = { themeColor: "#07070C" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
