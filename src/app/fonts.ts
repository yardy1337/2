import localFont from "next/font/local";

/* Шрифты лежат в проекте (SIL OFL, кириллица + латиница), сайт не зависит от Google Fonts.
   Заголовочные — display: block: пока шрифт грузится (он в preload), заголовок не показывается
   запасным жирным шрифтом и не «прыгает» на тонкий. */
export const golos = localFont({
  src: "./fonts/golos-text.woff2",
  weight: "400 600",
  display: "swap",
  variable: "--font-golos",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Arial", "sans-serif"],
});

export const cormorant = localFont({
  src: [
    { path: "./fonts/cormorant.woff2", weight: "500 600", style: "normal" },
    { path: "./fonts/cormorant-italic.woff2", weight: "500 600", style: "italic" },
  ],
  display: "block",
  variable: "--font-cormorant",
  adjustFontFallback: "Times New Roman",
  fallback: ["Georgia", "serif"],
});

export const cormorantSC = localFont({
  src: "./fonts/cormorant-sc-500.woff2",
  weight: "500",
  display: "block",
  variable: "--font-cormorant-sc",
  adjustFontFallback: "Times New Roman",
  fallback: ["Georgia", "serif"],
});
