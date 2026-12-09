import Link from "next/link";
import type { CatalogCard } from "@/server/catalog/catalog";
import { Badge, DemoMark, Price, ProductImage } from "../ui";

const AV = {
  READY_NOW: ["green", "Готов к покупке"],
  ON_REQUEST: ["amber", "К заказу с подтверждением"],
  UNAVAILABLE: ["gray", "Сейчас недоступен"],
  CUSTOM: ["gray", "Цена после согласования"],
  IN_STOCK: ["green", "В наличии"],
  SOLD_OUT: ["gray", "Нет в наличии"],
} as const;

export function ProductCard({ p }: { p: CatalogCard }) {
  const [tone, label] = AV[p.availability];
  const off = p.availability === "UNAVAILABLE" || p.availability === "SOLD_OUT";
  return (
    <Link href={`/product/${p.slug}`} className={`group flex flex-col min-w-0 ${off ? "opacity-60" : ""}`}>
      <div className="relative aspect-[4/5] overflow-hidden bg-sand">
        <ProductImage k={p.imageKey} alt={p.name} className="w-full h-full transition-transform duration-[1000ms] ease-[cubic-bezier(.2,.7,.2,1)] [@media(hover:hover)]:group-hover:scale-[1.04]" />
        <div className="absolute top-2.5 left-2.5 flex gap-1 flex-wrap">
          {p.isDemo && <DemoMark />}
          {p.isExamplePhoto && p.type !== "READY" && <span className="chip bg-[#0b0908cc] text-gold-2">Фото — пример</span>}
        </div>
        <div className="absolute inset-2 border border-gold-2/0 group-hover:border-gold-2/40 transition-colors duration-500 pointer-events-none" />
      </div>
      <div className="pt-3 flex flex-col gap-1 flex-1">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-x-3 gap-y-0.5">
          <p className="font-display text-[21px] sm:text-[24px] leading-[1.05] min-w-0 break-words">{p.name}</p>
          <Price kop={p.priceKop} className={`text-[15px] ${p.priceKop != null ? "whitespace-nowrap" : "text-ink-soft text-[13px]"}`} />
        </div>
        <p className="text-[13px] text-ink-soft line-clamp-2">{p.shortComposition}</p>
        <div className="mt-auto pt-1.5"><Badge tone={tone}>{label}</Badge></div>
      </div>
    </Link>
  );
}

export function ProductGrid({ items }: { items: CatalogCard[] }) {
  return <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-10">{items.map((p, i) => <div key={p.id} data-rv style={{ "--rv-d": `${(i % 4) * 90}ms` } as React.CSSProperties}><ProductCard p={p} /></div>)}</div>;
}

/** Горизонтальная лента карточек — для главной. */
export function ProductRail({ items }: { items: CatalogCard[] }) {
  return (
    <div className="-mx-4 sm:-mx-6 px-4 sm:px-6 overflow-x-auto overscroll-x-contain snap-x snap-mandatory [scrollbar-width:thin] [scrollbar-color:var(--color-gold)_transparent]">
      <div className="grid grid-flow-col auto-cols-[68%] sm:auto-cols-[40%] lg:auto-cols-[calc(25%-15px)] gap-4 sm:gap-5 pb-3">
        {items.map((p) => (
          <div key={p.id} className="snap-start"><ProductCard p={p} /></div>
        ))}
      </div>
    </div>
  );
}
