import Link from "next/link";
import { connection } from "next/server";
import { CartButton } from "@/components/shop/header";
import { getSettings } from "@/server/settings";
import { SwRegister } from "@/components/shop/sw-register";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const s = await getSettings();
  return (
    <>
      <header className="sticky top-0 z-30 bg-cream/90 backdrop-blur border-b border-linen/70">
        <div className="mx-auto max-w-6xl px-4 h-16 flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={36} height={36} className="rounded-xl" />
            <span className="min-w-0">
              <span className="block font-semibold text-lg leading-none" style={{ fontFamily: "var(--font-serif)" }}>Настенька</span>
              <span className="block text-xs muted truncate">{s.city}</span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-1">
            <Link href="/catalog" className="btn-ghost btn-sm !px-3 hidden sm:inline-flex">Каталог</Link>
            <Link href="/orders" className="btn-ghost btn-sm !px-3">Мои заказы</Link>
            <CartButton />
          </nav>
        </div>
      </header>
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-5 sm:py-8">{children}</main>
      <footer className="border-t border-linen/70 mt-10">
        <div className="mx-auto max-w-6xl px-4 py-8 text-sm muted grid gap-2 sm:grid-cols-2">
          <div>
            <p className="font-medium text-ink">«{s.shopName}» — цветы и подарки</p>
            <p>{s.address}</p>
            {s.phone && <p><a href={`tel:${s.phone}`} className="underline">{s.phone}</a></p>}
            {s.workingHours && <p>{s.workingHours}</p>}
          </div>
          <div className="flex flex-col gap-1 sm:items-end">
            <Link href="/info/delivery" className="underline">Доставка и оплата</Link>
            <Link href="/info/returns" className="underline">Отмена и возврат</Link>
            <Link href="/info/privacy" className="underline">Обработка персональных данных</Link>
            <Link href="/info/offer" className="underline">Публичная оферта</Link>
          </div>
        </div>
      </footer>
      <SwRegister />
    </>
  );
}
