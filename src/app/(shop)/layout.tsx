import Link from "next/link";
import type { Viewport } from "next";
import { connection } from "next/server";
import { CartButton } from "@/components/shop/header";
import { getSettings } from "@/server/settings";
import { SwRegister } from "@/components/shop/sw-register";
import { Mark, Wordmark } from "@/components/shop/brand";
import { LiveMark } from "@/components/shop/live-mark";
import { Reveal } from "@/components/shop/reveal";
import { HeaderScroll } from "@/components/shop/header-scroll";

export const viewport: Viewport = { themeColor: "#0b0908", viewportFit: "cover" };

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const s = await getSettings();
  return (
    <div className="lac flex-1 flex flex-col min-h-full">
      <header id="site-header" className="sticky top-0 z-30 bg-lac border-b border-linen pt-[env(safe-area-inset-top)] before:content-[''] before:absolute before:inset-x-0 before:bottom-full before:h-[200px] before:bg-lac">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center gap-3">
          <Link href="/" className="flex items-center gap-3 min-w-0" aria-label="Настенька — на главную">
            <LiveMark id="hm" size={26} />
            <span className="min-w-0">
              <Wordmark className="block text-[18px] sm:text-[20px] leading-none" />
              <span className="block text-[11px] text-ink-soft truncate mt-1 tracking-wide">{s.city}</span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-1 text-sm">
            <Link href="/catalog" className="btn-ghost btn-sm !px-3 hidden sm:inline-flex hover:!bg-transparent hover:text-gold-2">Каталог</Link>
            <Link href="/orders" className="btn-ghost btn-sm !px-3 hover:!bg-transparent hover:text-gold-2">Мои заказы</Link>
            <CartButton />
          </nav>
        </div>
      </header>
      <Reveal />
      <HeaderScroll />
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-10">{children}</main>
      <div className="mt-16" data-rv="band" aria-hidden><div className="orn-band" /></div>
      <footer>
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 text-sm text-ink-soft grid gap-8 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3 mb-2"><Mark size={30} /><Wordmark className="text-[22px]" /></div>
            <p className="text-ink">«{s.shopName}» — цветы и подарки</p>
            <p>{s.address}</p>
            {s.phone && <p><a href={`tel:${s.phone}`} className="underline decoration-gold/40 underline-offset-4 hover:text-gold-2">{s.phone}</a></p>}
            {s.workingHours && <p>{s.workingHours}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <p className="caps text-[15px]">лавка</p>
            <Link href="/catalog?type=READY" className="hover:text-gold-2">Готовые букеты</Link>
            <Link href="/catalog?type=STANDARD" className="hover:text-gold-2">Букеты на заказ</Link>
            <Link href="/catalog?type=ADDON" className="hover:text-gold-2">Подарки</Link>
            <Link href="/custom" className="hover:text-gold-2">Индивидуальный заказ</Link>
          </div>
          <div className="flex flex-col gap-2">
            <p className="caps text-[15px]">покупателям</p>
            <Link href="/info/delivery" className="hover:text-gold-2">Доставка и оплата</Link>
            <Link href="/info/returns" className="hover:text-gold-2">Отмена и возврат</Link>
            <Link href="/info/privacy" className="hover:text-gold-2">Обработка персональных данных</Link>
            <Link href="/info/offer" className="hover:text-gold-2">Публичная оферта</Link>
            <Link href="/info/photos" className="hover:text-gold-2">Авторы фотографий</Link>
          </div>
        </div>
      </footer>
      <SwRegister />
    </div>
  );
}
