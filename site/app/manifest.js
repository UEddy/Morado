export default function manifest() {
  return {
    name: "Morado",
    short_name: "Morado",
    description: "A digital twin of two markets' real traders, with every forecast sealed on Hedera before its window.",
    start_url: "/",
    display: "standalone",
    background_color: "#07070C",
    theme_color: "#07070C",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
