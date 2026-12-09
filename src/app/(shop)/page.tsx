import Link from "next/link";
import { listCatalog } from "@/server/catalog/catalog";
import { prisma } from "@/server/db";
import { ProductGrid } from "@/components/shop/product-card";

export default async function Home() {
  const now = new Date();
  const [ready, popular, fresh, gifts, promos] = await Promise.all([
    listCatalog({ type: "READY", limit: 4 }),
    listCatalog({ type: "STANDARD", popular: true, limit: 4 }),
    listCatalog({ type: "STANDARD", limit: 4 }),
    listCatalog({ type: "ADDON", limit: 4 }),
    prisma.promotion.findMany({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } }, take: 3 }),
  ]);
  const tiles = [
    { href: "/catalog?type=READY", title: "Готовые букеты", text: "Уже собраны — можно оплатить сразу" },
    { href: "/catalog?type=STANDARD", title: "Букеты на заказ", text: "Выберите цвета, флорист подтвердит" },
    { href: "/catalog?category=gift-sets", title: "Подарки", text: "Игрушки, сладости, открытки" },
    { href: "/custom", title: "Индивидуальный заказ", text: "Опишите идею и бюджет" },
  ];
  return (
    <div className="flex flex-col gap-10">
      <section className="pt-2">
        <h1 className="h1 max-w-xl">Цветы и подарки с доставкой по Александровскому</h1>
        <p className="muted mt-3 max-w-xl">Семейный цветочный магазин. Честные цены: в каждом букете видно, из чего он состоит и сколько стоит.</p>
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {tiles.map((t) => (
            <Link key={t.href} href={t.href} className="card p-4 hover:border-accent/50 transition-colors">
              <p className="font-medium">{t.title}</p>
              <p className="text-xs muted mt-1">{t.text}</p>
            </Link>
          ))}
        </div>
      </section>

      {promos.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2">
          {promos.map((p) => (
            <div key={p.id} className="rounded-[var(--radius-card)] bg-sand px-5 py-4">
              <p className="text-xs uppercase tracking-wide text-accent font-medium">Акция{p.isDemo ? " · ТЕСТ" : ""}</p>
              <p className="font-medium mt-1">{p.name}</p>
              {p.description && <p className="text-sm muted mt-1">{p.description}</p>}
            </div>
          ))}
        </section>
      )}

      <Section title="Готовые букеты в наличии" href="/catalog?type=READY" items={ready} empty="Сейчас готовых букетов нет — закажите букет с подтверждением" />
      <Section title="Популярные" href="/catalog?popular=1" items={popular} />
      <Section title="Новинки" href="/catalog?type=STANDARD" items={fresh} />
      <Section title="Подарки и дополнения" href="/catalog?type=ADDON" items={gifts} />
    </div>
  );
}

function Section({ title, href, items, empty }: { title: string; href: string; items: Awaited<ReturnType<typeof listCatalog>>; empty?: string }) {
  if (items.length === 0 && !empty) return null;
  return (
    <section>
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="h2">{title}</h2>
        <Link href={href} className="text-sm text-accent">Все →</Link>
      </div>
      {items.length ? <ProductGrid items={items} /> : <p className="muted">{empty}</p>}
    </section>
  );
}
