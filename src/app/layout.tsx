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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={`h-full antialiased ${golos.variable} ${cormorant.variable} ${cormorantSC.variable}`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
