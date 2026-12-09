import type { Metadata, Viewport } from "next";
import "./globals.css";
import { cormorant, cormorantSC, golos } from "./fonts";

export const metadata: Metadata = {
  title: { default: "Настенька — цветы и подарки", template: "%s · Настенька" },
  description: "Цветы и подарки с доставкой в с. Александровское. Готовые букеты, букеты на заказ, индивидуальные композиции.",
  applicationName: "Настенька",
  appleWebApp: { capable: true, title: "Настенька", statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/favicon-32.png", sizes: "32x32", type: "image/png" }], apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#faf7f2",
  width: "device-width",
  initialScale: 1,
};

/* Пока грузятся шрифты, страница прозрачна: иначе на медленном мобильном интернете
   браузер через ~3 с показывает запасной (более жирный) шрифт, а потом «перескакивает»
   на тонкий Cormorant. Ждём не дольше 6 с, затем показываем как есть. */
const FONT_GATE = `(function(d){var h=d.documentElement;if(!d.fonts||!d.fonts.load||!window.Promise)return;h.classList.add("fl");var t,i;function r(){clearTimeout(t);clearInterval(i);h.classList.remove("fl")}t=setTimeout(r,6000);function f(v){return getComputedStyle(h).getPropertyValue(v).split(",")[0].trim()}i=setInterval(function(){var c=f("--font-cormorant"),s=f("--font-cormorant-sc"),g=f("--font-golos");if(!c||!g)return;clearInterval(i);var L=["500 1em "+c,"italic 500 1em "+c,"400 1em "+g];if(s)L.push("500 1em "+s);Promise.all(L.map(function(x){return d.fonts.load(x,"Аа")})).then(r,r)},30)})(document)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning className={`h-full antialiased ${golos.variable} ${cormorant.variable} ${cormorantSC.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FONT_GATE }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
