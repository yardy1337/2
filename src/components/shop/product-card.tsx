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
    <Link href={`/product/${p.slug}`} className={`card overflow-hidden flex flex-col group ${off ? "opacity-70" : ""}`}>
      <div className="relative aspect-square">
        <ProductImage k={p.imageKey} alt={p.name} className="w-full h-full group-hover:scale-[1.02] transition-transform" />
        <div className="absolute top-2 left-2 flex gap-1 flex-wrap">
          {p.isDemo && <DemoMark />}
          {p.isExamplePhoto && p.type !== "READY" && <span className="chip bg-white/90 text-ink-soft">Фото — пример</span>}
        </div>
      </div>
      <div className="p-3 sm:p-4 flex flex-col gap-1.5 flex-1">
        <p className="font-medium leading-snug">{p.name}</p>
        <p className="text-xs muted line-clamp-2">{p.shortComposition}</p>
        <div className="mt-auto pt-2 flex flex-col gap-1.5">
          <Price kop={p.priceKop} className="text-lg font-semibold" />
          <Badge tone={tone}>{label}</Badge>
        </div>
      </div>
    </Link>
  );
}

export function ProductGrid({ items }: { items: CatalogCard[] }) {
  return <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>;
}
