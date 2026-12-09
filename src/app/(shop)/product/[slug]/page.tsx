import Link from "next/link";
import { notFound } from "next/navigation";
import { getProductDetail } from "@/server/catalog/catalog";
import { AddToCart } from "@/components/shop/add-to-cart";
import { Badge, DemoMark, Notice, Price, ProductImage } from "@/components/ui";
import { formatRub } from "@/lib/money";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await getProductDetail(slug);
  if (!d) notFound();
  const { card, product: p, ingredients, defaultPrice } = d;
  const prepH = Math.max(1, Math.round(p.prepMinutes / 60));
  let disabledReason: string | null = null;
  if (card.availability === "UNAVAILABLE") disabledReason = `Сейчас нельзя собрать: нет ${card.missing.join(", ")}. Загляните позже или оформите индивидуальный заказ.`;
  if (card.availability === "SOLD_OUT") disabledReason = "Этот букет уже купили.";
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
      <div className="flex flex-col gap-3">
        <div className="relative">
          <ProductImage k={p.images[0]} alt={p.name} className="w-full aspect-square rounded-[var(--radius-card)]" />
          <div className="absolute top-3 left-3 flex gap-1">
            {p.isDemo && <DemoMark />}
            {p.isExamplePhoto && p.type !== "READY" && <span className="chip bg-white/90 text-ink-soft">Фото — пример прошлой работы</span>}
          </div>
        </div>
        {p.images.length > 1 && (
          <div className="flex gap-2 overflow-x-auto">
            {p.images.slice(1).map((k) => <ProductImage key={k} k={k} alt={p.name} className="size-20 rounded-xl shrink-0" />)}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-5">
        <div>
          <p className="text-sm muted"><Link href="/catalog" className="underline">Каталог</Link>{p.categories[0] ? ` · ${p.categories[0]}` : ""}</p>
          <h1 className="h1 mt-1">{p.name}</h1>
          <div className="flex items-center gap-3 mt-3 flex-wrap">
            <Price kop={defaultPrice?.unitPriceKop ?? card.priceKop} className="text-2xl font-semibold" />
            {card.availability === "READY_NOW" && <Badge tone="green">Готов к покупке{p.freeQty && p.freeQty > 1 ? ` · ${p.freeQty} шт.` : ""}</Badge>}
            {card.availability === "ON_REQUEST" && <Badge tone="amber">Доступен к заказу с подтверждением</Badge>}
            {card.availability === "IN_STOCK" && <Badge tone="green">В наличии</Badge>}
            {(card.availability === "UNAVAILABLE" || card.availability === "SOLD_OUT") && <Badge>Сейчас недоступен</Badge>}
          </div>
        </div>
        {p.description && <p className="muted leading-relaxed">{p.description}</p>}

        {p.type === "STANDARD" && (
          <Notice tone="amber">
            Букет собирается под заказ. Флорист проверит количество цветов и подтвердит заказ — <b>деньги спишутся только после подтверждения</b>.
            Ориентировочно подготовка — {prepH} ч.
          </Notice>
        )}
        {p.type === "READY" && <Notice tone="green">Букет уже собран и ждёт в магазине. Можно оплатить сразу.</Notice>}

        {p.type === "STANDARD" && (
          <div>
            <p className="font-medium mb-2">Состав</p>
            <ul className="text-sm flex flex-col gap-1">
              {ingredients.map((i) => <li key={i.id}>{i.flowerTypeName} — {i.quantity} шт.{!i.isRequired ? " (если есть в наличии)" : ""}</li>)}
              {p.components.map((c, i) => <li key={"c" + i}>{c.name} — {formatRub(c.retailPriceKop * c.quantity)}</li>)}
              {p.laborPriceKop > 0 && <li>Работа флориста — {formatRub(p.laborPriceKop)}</li>}
            </ul>
          </div>
        )}
        {p.type === "READY" && card.shortComposition && <p className="text-sm"><span className="font-medium">Состав:</span> {card.shortComposition}</p>}

        {p.type !== "CUSTOM" && (
          <AddToCart
            productId={p.id}
            name={p.name}
            imageKey={p.images[0] ?? null}
            type={p.type}
            ingredients={ingredients}
            initialBreakdown={defaultPrice?.breakdown ?? []}
            initialPriceKop={defaultPrice?.unitPriceKop ?? null}
            disabledReason={disabledReason}
            maxQty={p.type === "READY" ? p.freeQty : null}
          />
        )}
        {p.isDemo && <p className="text-xs muted">Это демонстрационный товар: цена и фото тестовые.</p>}
      </div>
    </div>
  );
}
