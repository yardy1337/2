import Link from "next/link";
import { listCatalog, listCategories, listFlowerTypes } from "@/server/catalog/catalog";
import { ProductGrid } from "@/components/shop/product-card";
import { Empty } from "@/components/ui";

export const metadata = { title: "Каталог" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function Catalog({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const type = one(sp.type);
  const f = {
    category: one(sp.category),
    type: type === "READY" || type === "STANDARD" || type === "ADDON" ? type : undefined,
    minKop: one(sp.min) ? Number(one(sp.min)) * 100 : undefined,
    maxKop: one(sp.max) ? Number(one(sp.max)) * 100 : undefined,
    flower: one(sp.flower),
    purpose: one(sp.purpose),
    onlyAvailable: one(sp.available) === "1",
    popular: one(sp.popular) === "1",
    q: one(sp.q)?.slice(0, 200),
    sort: (one(sp.sort) as "price_asc" | "price_desc" | undefined) ?? undefined,
  } as const;
  const [items, cats, flowers] = await Promise.all([listCatalog(f), listCategories(), listFlowerTypes()]);
  const purposes = ["день рождения", "без повода", "юбилей", "свадьба", "8 марта", "день матери", "годовщина"];
  const activeCat = cats.find((c) => c.slug === f.category);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="caps text-[14px]">{f.q ? "подбор" : "лавка"}</p>
        <h1 className="h1 mt-2">{f.q ? <>«{f.q}»</> : activeCat?.name ?? (f.type === "READY" ? "Готовые букеты" : f.type === "STANDARD" ? "Букеты на заказ" : f.type === "ADDON" ? "Подарки" : f.purpose ? `Повод: ${f.purpose}` : "Каталог")}</h1>
        {f.q && <p className="text-ink-soft mt-2 text-sm">Нашли {items.length} {plural(items.length)}. <Link href="/catalog" className="underline underline-offset-4">Показать всё</Link></p>}
      </div>
      <div className="-mx-4 px-4 overflow-x-auto">
        <div className="flex gap-2 w-max pb-1">
          <Link href="/catalog" className={`chip !text-sm !py-2 !px-4 border ${!f.category && !f.type ? "bg-ink text-white border-ink" : "bg-white border-linen"}`}>Все</Link>
          {cats.map((c) =>
            c.slug === "custom" ? (
              <Link key={c.id} href="/custom" className="chip !text-sm !py-2 !px-4 border bg-white border-linen">{c.name}</Link>
            ) : (
              <Link key={c.id} href={`/catalog?category=${c.slug}`} className={`chip !text-sm !py-2 !px-4 border ${f.category === c.slug ? "bg-ink text-white border-ink" : "bg-white border-linen"}`}>{c.name}</Link>
            ),
          )}
        </div>
      </div>
      <details className="card p-4" open={!!(f.minKop || f.maxKop || f.flower || f.purpose || f.onlyAvailable)}>
        <summary className="cursor-pointer font-medium">Фильтры</summary>
        <form className="mt-4 grid gap-3 sm:grid-cols-3" action="/catalog">
          {f.category && <input type="hidden" name="category" value={f.category} />}
          {f.type && <input type="hidden" name="type" value={f.type} />}
          {f.q && <input type="hidden" name="q" value={f.q} />}
          <div className="grid grid-cols-2 gap-2">
            <label><span className="label">Цена от, ₽</span><input className="field" name="min" inputMode="numeric" defaultValue={one(sp.min)} /></label>
            <label><span className="label">до, ₽</span><input className="field" name="max" inputMode="numeric" defaultValue={one(sp.max)} /></label>
          </div>
          <label><span className="label">Цветок в составе</span>
            <select className="field" name="flower" defaultValue={f.flower ?? ""}>
              <option value="">Любой</option>
              {flowers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label><span className="label">Повод</span>
            <select className="field" name="purpose" defaultValue={f.purpose ?? ""}>
              <option value="">Любой</option>
              {purposes.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 min-h-12"><input type="checkbox" name="available" value="1" defaultChecked={f.onlyAvailable} className="size-5 accent-accent" /> Только доступные сейчас</label>
          <label><span className="label">Сортировка</span>
            <select className="field" name="sort" defaultValue={f.sort ?? ""}>
              <option value="">Сначала новые</option>
              <option value="price_asc">Сначала дешевле</option>
              <option value="price_desc">Сначала дороже</option>
            </select>
          </label>
          <div className="flex gap-2 items-end">
            <button className="btn-primary flex-1">Показать</button>
            <Link href={f.category ? `/catalog?category=${f.category}` : "/catalog"} className="btn-secondary">Сбросить</Link>
          </div>
        </form>
      </details>
      {items.length ? (
        <ProductGrid items={items} />
      ) : (
        <Empty title="Ничего не нашлось" text="Попробуйте изменить фильтры или закажите индивидуальный букет." action={<Link href="/custom" className="btn-primary">Индивидуальный заказ</Link>} />
      )}
    </div>
  );
}

function plural(n: number) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return "позицию";
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return "позиции";
  return "позиций";
}
