import Link from "next/link";
import { prisma } from "@/server/db";
import { requireStaffPage } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { formatDateTimeRu } from "@/lib/time";
import { formatRub, kopToRubString } from "@/lib/money";
import { Flash, one, type SP } from "@/components/admin/flash";
import { addFlower, saveBulk, savePrices, setVariantActive, toggleType } from "./actions";

export const metadata = { title: "Наличие цветов" };

export default async function Flowers({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireStaffPage();
  const prices = one(sp.prices) === "1" && u.role === "ADMIN";
  const [types, s] = await Promise.all([
    prisma.flowerType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { variants: { orderBy: { color: "asc" } } } }),
    getSettings(),
  ]);
  return (
    <>
      <Flash sp={sp} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="mr-auto">
          <h1 className="h1">Наличие цветов</h1>
          <p className="text-sm muted">Обновлено: {formatDateTimeRu(s.availabilityUpdatedAt)}. Наличие вида не гарантирует количество — заказы всё равно подтверждаете вы.</p>
        </div>
        {u.role === "ADMIN" && <Link href={prices ? "/admin/flowers" : "/admin/flowers?prices=1"} className="btn-secondary btn-sm">{prices ? "← К наличию" : "Цены и виды"}</Link>}
      </div>

      {!prices ? (
        <form action={saveBulk} className="flex flex-col gap-3">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {types.filter((t) => t.isActive).map((t) => (
              <fieldset key={t.id} className="card p-4">
                <div className="flex items-center justify-between mb-2 gap-2">
                  <legend className="font-semibold">{t.name}</legend>
                  <span className="flex gap-1">
                    <button formAction={toggleType.bind(null, t.id, true)} className="chip bg-sage/15 text-sage !py-1.5">все есть</button>
                    <button formAction={toggleType.bind(null, t.id, false)} className="chip bg-sand !py-1.5">всех нет</button>
                  </span>
                </div>
                <ul className="flex flex-col gap-1">
                  {t.variants.filter((v) => v.isActive).map((v) => (
                    <li key={v.id}>
                      <input type="hidden" name="variantIds" value={v.id} />
                      <label className="flex items-center gap-3 min-h-11 cursor-pointer">
                        <input type="checkbox" name="available" value={v.id} defaultChecked={v.isAvailable} className="size-6 accent-sage" />
                        <span className="size-4 rounded-full border border-linen" style={{ background: v.colorHex ?? "#ddd" }} />
                        <span className="flex-1">{v.color}</span>
                        <span className="text-sm muted tabular-nums">{formatRub(v.retailPriceKop)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>
          <button className="btn-primary sticky bottom-3 shadow-lg">Сохранить наличие</button>
        </form>
      ) : (
        <>
          <form action={savePrices} className="card p-4 flex flex-col gap-3">
            <h2 className="h2">Розничные цены за штуку</h2>
            <p className="text-sm muted">Новые цены сразу используются в расчётах букетов. Оформленные заказы сохраняют свою цену.</p>
            <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
              {types.flatMap((t) => t.variants.map((v) => (
                <div key={v.id} className={`flex items-center gap-2 ${v.isActive ? "" : "opacity-50"}`}>
                  <input type="hidden" name="variantIds" value={v.id} />
                  <span className="flex-1">{t.name} — {v.color}</span>
                  <input name={`price_${v.id}`} defaultValue={kopToRubString(v.retailPriceKop)} className="field !w-28 !min-h-10" inputMode="decimal" aria-label={`Цена ${t.name} ${v.color}`} />
                  <span className="muted">₽</span>
                  <button formAction={setVariantActive.bind(null, v.id, !v.isActive)} className="chip bg-sand !py-1.5">{v.isActive ? "снять" : "вернуть"}</button>
                </div>
              )))}
            </div>
            <button className="btn-primary">Сохранить цены</button>
          </form>
          <form action={addFlower} className="card p-4 grid gap-2 sm:grid-cols-5 items-end">
            <h2 className="h2 sm:col-span-5">Добавить вид или цвет</h2>
            <label><span className="label">Вид</span><input name="type" className="field" list="flower-types" placeholder="Роза" /></label>
            <datalist id="flower-types">{types.map((t) => <option key={t.id} value={t.name} />)}</datalist>
            <label><span className="label">Цвет</span><input name="color" className="field" placeholder="Белая" /></label>
            <label><span className="label">Цена, ₽/шт</span><input name="price" className="field" inputMode="decimal" /></label>
            <label><span className="label">Оттенок</span><input name="hex" type="color" className="field !p-1" defaultValue="#ffffff" /></label>
            <label className="flex items-center gap-2 min-h-12"><input type="checkbox" name="available" defaultChecked className="size-5" /> есть сейчас</label>
            <button className="btn-secondary sm:col-span-5">Добавить</button>
          </form>
        </>
      )}
    </>
  );
}
