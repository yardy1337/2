import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Настенька — цветы и подарки", template: "%s · Настенька" },
  description: "Цветы и подарки с доставкой в с. Александровское. Готовые букеты, букеты на заказ, индивидуальные композиции.",
  applicationName: "Настенька",
  appleWebApp: { capable: true, title: "Настенька", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#faf7f2",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
