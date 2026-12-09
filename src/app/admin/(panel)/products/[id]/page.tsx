import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/server/db";
import { requireStaffPage } from "@/server/auth/session";
import { loadVariants, productInclude, toPricing } from "@/server/catalog/load";
import { priceProduct } from "@/server/pricing/price-product";
import { computeRecipeAvailability } from "@/server/pricing/availability";
import { formatRub, kopToRubString } from "@/lib/money";
import { Flash, type SP } from "@/components/admin/flash";
import { Badge, Notice, ProductImage } from "@/components/ui";
import { addComponent, addImage, addIngredient, deleteImage, removeComponent, removeIngredient, saveProduct, setMainImage } from "../actions";

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("ADMIN");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [p, cats, types, variants] = await Promise.all([
    prisma.product.findUnique({ where: { id }, include: productInclude }),
    prisma.catalogCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.flowerType.findMany({ where: { isActive: true }, include: { variants: { where: { isActive: true } } }, orderBy: { sortOrder: "asc" } }),
    loadVariants(),
  ]);
  if (!p) notFound();
  let price: number | null = null;
  let priceErr: string | null = null;
  try {
    price = priceProduct(toPricing(p), variants).unitPriceKop;
  } catch (e) {
    priceErr = (e as Error).message;
  }
  const avail = p.type === "STANDARD" ? computeRecipeAvailability(toPricing(p).ingredients, variants) : null;
  const B = <A extends unknown[]>(fn: (id: string, ...a: A) => Promise<void>) => fn.bind(null, p.id) as unknown as (...a: A) => Promise<void>;
  const catIds = new Set(p.categories.map((c) => c.categoryId));
  return (
    <>
      <Link href={`/admin/products?type=${p.type}`} className="text-sm muted">← Каталог</Link>
      <Flash sp={sp} />
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-auto">{p.name}</h1>
        {p.status === "PUBLISHED" && <Link href={`/product/${p.slug}`} target="_blank" className="btn-ghost btn-sm">На витрине ↗</Link>}
      </div>
      {p.type === "STANDARD" && (
        <Notice tone={avail?.available ? "green" : "amber"}>
          Цена по рецептуре сейчас: <b>{price != null ? formatRub(price) : "—"}</b>{priceErr ? ` (${priceErr})` : ""}.{" "}
          {avail?.available ? "Все цветы есть в наличии." : `Недоступен: нет ${avail?.missing.join(", ")}.`}
        </Notice>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <form action={B(saveProduct)} className="card p-4 flex flex-col gap-3">
          <h2 className="h2">Основное</h2>
          <label><span className="label">Название</span><input name="name" className="field" defaultValue={p.name} /></label>
          <label><span className="label">Адрес страницы (/product/…)</span><input name="slug" className="field" defaultValue={p.slug} /></label>
          <label><span className="label">Описание</span><textarea name="description" className="field" rows={3} defaultValue={p.description} /></label>
          <label><span className="label">Краткий состав для карточки</span><input name="shortComposition" className="field" defaultValue={p.shortComposition} /></label>
          {p.type === "STANDARD" ? (
            <label><span className="label">Работа флориста / оформление, ₽</span><input name="labor" className="field" inputMode="decimal" defaultValue={kopToRubString(p.laborPriceKop)} /></label>
          ) : (
            <label><span className="label">Цена, ₽</span><input name="basePrice" className="field" inputMode="decimal" defaultValue={p.basePriceKop != null ? kopToRubString(p.basePriceKop) : ""} /></label>
          )}
          {p.type === "READY" && <label><span className="label">Экземпляров всего (в резерве: {p.inventory?.quantityReserved ?? 0})</span><input name="stock" className="field" inputMode="numeric" defaultValue={p.inventory?.quantityAvailable ?? 0} /></label>}
          {p.type === "ADDON" && (
            <div className="grid grid-cols-2 gap-2 items-end">
              <label className="flex items-center gap-2 min-h-12"><input type="checkbox" name="trackStock" defaultChecked={!!p.inventory} className="size-5" /> Учитывать остаток</label>
              <label><span className="label">Остаток</span><input name="stock" className="field" inputMode="numeric" defaultValue={p.inventory?.quantityAvailable ?? 0} /></label>
            </div>
          )}
          <label><span className="label">Время подготовки, мин</span><input name="prepMinutes" className="field" inputMode="numeric" defaultValue={p.prepMinutes} /></label>
          <label><span className="label">Поводы (через запятую)</span><input name="purposes" className="field" defaultValue={p.purposes.join(", ")} /></label>
          <fieldset>
            <legend className="label">Категории</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {cats.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="categories" value={c.id} defaultChecked={catIds.has(c.id)} className="size-4" />{c.name}</label>)}
            </div>
          </fieldset>
          <div className="flex flex-col gap-1 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="isPremium" defaultChecked={p.isPremium} className="size-4" /> Премиум (для акций)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="isPopular" defaultChecked={p.isPopular} className="size-4" /> Показывать в «Популярных»</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="isExamplePhoto" defaultChecked={p.isExamplePhoto} className="size-4" /> Фото — пример прошлой работы (будет подписано)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="isDemo" defaultChecked={p.isDemo} className="size-4" /> Тестовый товар (пометка «ТЕСТ»)</label>
          </div>
          <label><span className="label">Статус</span>
            <select name="status" className="field" defaultValue={p.status}>
              <option value="DRAFT">Черновик</option><option value="PUBLISHED">Опубликован</option><option value="ARCHIVED">Архив (скрыт, история заказов сохраняется)</option>
            </select>
          </label>
          <button className="btn-primary">Сохранить</button>
        </form>

        <div className="flex flex-col gap-4">
          <section className="card p-4 flex flex-col gap-3">
            <h2 className="h2">Фото</h2>
            <p className="text-xs muted">Только реальные фото товаров магазина. Сгенерированные изображения публиковать нельзя.</p>
            <div className="flex flex-wrap gap-2">
              {p.images.map((im) => (
                <div key={im.id} className="flex flex-col gap-1 items-center">
                  <ProductImage k={im.storageKey} alt="" className={`size-24 rounded-xl ${im.isMain ? "ring-2 ring-accent" : ""}`} />
                  <div className="flex gap-1">
                    {!im.isMain && <form action={setMainImage.bind(null, p.id, im.id)}><button className="chip bg-sand">главное</button></form>}
                    <form action={deleteImage.bind(null, p.id, im.id)}><button className="chip bg-sand text-danger">×</button></form>
                  </div>
                </div>
              ))}
            </div>
            <form action={B(addImage)} className="flex gap-2 items-center flex-wrap"><input type="file" name="photo" accept="image/*" className="text-sm" /><button className="btn-secondary btn-sm">Загрузить</button></form>
          </section>

          {p.type === "STANDARD" && (
            <section className="card p-4 flex flex-col gap-3">
              <h2 className="h2">Рецептура</h2>
              <ul className="flex flex-col gap-2 text-sm">
                {p.ingredients.map((i) => (
                  <li key={i.id} className="flex justify-between gap-2 border-b border-linen pb-2">
                    <span>
                      <b>{i.flowerType.name}</b> × {i.quantity}{!i.isRequired && <Badge>необязательный</Badge>}
                      <span className="block muted">Цвета: {i.allowedVariants.map((a) => variants.get(a.variantId)?.color).join(", ")}{i.pricingRule === "FIXED" ? ` · фикс. ${formatRub(i.fixedPriceKop ?? 0)}` : ""}</span>
                    </span>
                    <form action={removeIngredient.bind(null, p.id, i.id)}><button className="chip bg-sand text-danger">убрать</button></form>
                  </li>
                ))}
              </ul>
              <details>
                <summary className="cursor-pointer font-medium">+ Добавить цветок</summary>
                <form action={B(addIngredient)} className="flex flex-col gap-2 mt-2">
                  <label><span className="label">Цветок</span>
                    <select name="flowerTypeId" className="field">{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                  </label>
                  <fieldset>
                    <legend className="label">Допустимые цвета (отметьте цвета выбранного цветка; первый отмеченный — по умолчанию)</legend>
                    <div className="grid grid-cols-2 gap-1 text-sm max-h-48 overflow-y-auto">
                      {types.flatMap((t) => t.variants.map((v) => <label key={v.id} className="flex gap-2 items-center"><input type="checkbox" name="allowed" value={v.id} className="size-4" />{t.name} — {v.color}</label>))}
                    </div>
                  </fieldset>
                  <div className="grid grid-cols-2 gap-2">
                    <label><span className="label">Количество, шт.</span><input name="quantity" className="field" inputMode="numeric" defaultValue={1} /></label>
                    <label><span className="label">Фикс. цена за шт., ₽ (необяз.)</span><input name="fixedPrice" className="field" inputMode="decimal" /></label>
                  </div>
                  <label className="flex gap-2 items-center text-sm"><input type="checkbox" name="isRequired" defaultChecked className="size-4" /> Обязательный (без него букет недоступен)</label>
                  <button className="btn-secondary btn-sm">Добавить</button>
                </form>
              </details>
            </section>
          )}

          {p.type === "STANDARD" && (
            <section className="card p-4 flex flex-col gap-3">
              <h2 className="h2">Упаковка и материалы</h2>
              <ul className="text-sm flex flex-col gap-1">
                {p.components.map((c) => (
                  <li key={c.id} className="flex justify-between gap-2"><span>{c.name} × {c.quantity} — {formatRub(c.retailPriceKop * c.quantity)}</span><form action={removeComponent.bind(null, p.id, c.id)}><button className="chip bg-sand text-danger">×</button></form></li>
                ))}
              </ul>
              <form action={B(addComponent)} className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                <input name="name" className="field col-span-2 sm:col-span-1" placeholder="Название" />
                <select name="kind" className="field"><option value="PACKAGING">Упаковка</option><option value="RIBBON">Лента</option><option value="MATERIAL">Материал</option><option value="DECOR">Декор</option><option value="OTHER">Другое</option></select>
                <input name="quantity" className="field" inputMode="numeric" defaultValue={1} aria-label="Количество" />
                <input name="price" className="field" inputMode="decimal" placeholder="Цена, ₽" />
                <button className="btn-secondary btn-sm col-span-2 sm:col-span-4">Добавить</button>
              </form>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
