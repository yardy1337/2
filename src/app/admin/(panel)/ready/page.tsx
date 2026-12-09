import { prisma } from "@/server/db";
import { formatRub } from "@/lib/money";
import { Flash, type SP } from "@/components/admin/flash";
import { Badge, ProductImage } from "@/components/ui";
import { archiveReady, quickAdd, setQty, soldOffline } from "./actions";

export const metadata = { title: "Готовые букеты" };

export default async function Ready({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const items = await prisma.product.findMany({
    where: { type: "READY", status: { not: "ARCHIVED" } },
    include: { inventory: true, images: { where: { isMain: true } } },
    orderBy: { createdAt: "desc" },
  });
  return (
    <>
      <Flash sp={sp} />
      <h1 className="h1">Готовые букеты</h1>
      <details className="card p-4" open={items.length === 0}>
        <summary className="cursor-pointer font-semibold text-lg">+ Добавить букет на витрину</summary>
        <form action={quickAdd} className="grid gap-3 mt-3 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="label">Фото (можно сразу с камеры)</span><input type="file" name="photo" accept="image/*" capture="environment" required className="block text-sm" /></label>
          <label><span className="label">Название</span><input name="name" className="field" required /></label>
          <label><span className="label">Цена, ₽</span><input name="price" className="field" inputMode="decimal" required /></label>
          <label><span className="label">Состав</span><input name="composition" className="field" placeholder="розы × 7, эвкалипт" /></label>
          <label><span className="label">Количество</span><input name="qty" className="field" inputMode="numeric" defaultValue={1} /></label>
          <button className="btn-primary sm:col-span-2">Опубликовать</button>
        </form>
      </details>
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((p) => {
          const free = (p.inventory?.quantityAvailable ?? 0) - (p.inventory?.quantityReserved ?? 0);
          return (
            <li key={p.id} className="card p-3 flex gap-3">
              <ProductImage k={p.images[0]?.storageKey} alt={p.name} className="size-24 rounded-xl shrink-0" />
              <div className="flex-1 flex flex-col gap-2 min-w-0">
                <div className="flex justify-between gap-2"><p className="font-medium">{p.name}</p><p className="font-semibold">{formatRub(p.basePriceKop ?? 0)}</p></div>
                <div className="flex gap-1 flex-wrap">
                  <Badge tone={free > 0 ? "green" : "gray"}>Свободно: {free}</Badge>
                  {(p.inventory?.quantityReserved ?? 0) > 0 && <Badge tone="amber">В оплате: {p.inventory?.quantityReserved}</Badge>}
                  {p.isDemo && <Badge tone="amber">ТЕСТ</Badge>}
                </div>
                <div className="flex gap-2 flex-wrap">
                  <form action={soldOffline.bind(null, p.id)}><button className="btn-primary btn-sm" disabled={(p.inventory?.quantityAvailable ?? 0) === 0}>Продан в магазине</button></form>
                  {free <= 0 && (p.inventory?.quantityReserved ?? 0) > 0 && (
                    <form action={soldOffline.bind(null, p.id)}><input type="hidden" name="force" value="1" /><button className="btn-danger btn-sm">Продан всё равно</button></form>
                  )}
                  <form action={setQty.bind(null, p.id)} className="flex gap-1">
                    <input name="qty" className="field !w-16 !min-h-10" defaultValue={p.inventory?.quantityAvailable ?? 0} inputMode="numeric" aria-label="Всего экземпляров" />
                    <button className="btn-secondary btn-sm">OK</button>
                  </form>
                  <form action={archiveReady.bind(null, p.id)}><button className="btn-ghost btn-sm">Убрать</button></form>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
