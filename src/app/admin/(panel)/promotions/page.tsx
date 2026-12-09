import { prisma } from "@/server/db";
import { requireStaff, requireStaffPage } from "@/server/auth/session";
import { act, bool, int, kop, str } from "@/server/http/action";
import { audit } from "@/server/audit";
import { AppError } from "@/lib/errors";
import { formatRub } from "@/lib/money";
import { shopDate, shopDateTimeToUtc, addDays } from "@/lib/time";
import { Flash, type SP } from "@/components/admin/flash";
import { Badge } from "@/components/ui";

export const metadata = { title: "Акции и промокоды" };
const B = "/admin/promotions";

const dt = (fd: FormData, k: string, end = false) => {
  const v = str(fd, k);
  return v ? shopDateTimeToUtc(v, end ? "23:59" : "00:00") : null;
};

async function createPromotion(fd: FormData) {
  "use server";
  await act(B, async () => {
    const u = await requireStaff("ADMIN");
    const trigger = str(fd, "trigger");
    const discountType = str(fd, "discountType") as "AMOUNT" | "PERCENT";
    const value = discountType === "PERCENT" ? int(fd, "value") : kop(fd, "value");
    if (value <= 0 || (discountType === "PERCENT" && value > 100)) throw new AppError("BAD", "Неверный размер скидки");
    const startsAt = dt(fd, "startsAt"), endsAt = dt(fd, "endsAt", true);
    if (!startsAt || !endsAt || endsAt < startsAt) throw new AppError("BAD_DATES", "Проверьте даты акции");
    const targetProductId = str(fd, "target");
    if (!targetProductId) throw new AppError("NO_TARGET", "Выберите товар со скидкой");
    const p = await prisma.promotion.create({
      data: {
        name: str(fd, "name") || "Акция", description: str(fd, "description"),
        triggerPremium: trigger === "premium",
        triggerCategoryId: trigger.startsWith("cat:") ? trigger.slice(4) : null,
        triggerProductId: trigger.startsWith("prod:") ? trigger.slice(5) : null,
        targetProductId, discountType, discountValue: value, startsAt, endsAt, maxPerOrder: int(fd, "maxPerOrder", 1), combinableWithPromo: bool(fd, "combinable"),
      },
    });
    await audit(prisma, { actorUserId: u.id, action: "promotion.create", entityType: "Promotion", entityId: p.id });
    return "Акция создана";
  });
}

async function togglePromotion(id: string, active: boolean) {
  "use server";
  await act(B, async () => {
    const u = await requireStaff("ADMIN");
    await prisma.promotion.update({ where: { id }, data: { isActive: active } });
    await audit(prisma, { actorUserId: u.id, action: "promotion.toggle", entityType: "Promotion", entityId: id, diff: { active } });
    return active ? "Акция включена" : "Акция выключена";
  });
}

async function createCode(fd: FormData) {
  "use server";
  await act(B, async () => {
    const u = await requireStaff("ADMIN");
    const code = str(fd, "code").toUpperCase();
    if (!/^[A-ZА-ЯЁ0-9_-]{3,30}$/.test(code)) throw new AppError("BAD_CODE", "Код: 3–30 букв или цифр без пробелов");
    const discountType = str(fd, "discountType") as "AMOUNT" | "PERCENT" | "FREE_DELIVERY";
    const value = discountType === "PERCENT" ? int(fd, "value") : discountType === "AMOUNT" ? kop(fd, "value") : 0;
    if (discountType !== "FREE_DELIVERY" && (value <= 0 || (discountType === "PERCENT" && value > 100))) throw new AppError("BAD", "Неверный размер скидки");
    try {
      const c = await prisma.promoCode.create({
        data: {
          code, discountType, discountValue: value, minOrderKop: kop(fd, "minOrder"), startsAt: dt(fd, "startsAt"), endsAt: dt(fd, "endsAt", true),
          maxUses: str(fd, "maxUses") ? int(fd, "maxUses") : null, perPhoneLimit: str(fd, "perPhone") ? int(fd, "perPhone") : null,
          categoryIds: fd.getAll("categories").map(String),
        },
      });
      await audit(prisma, { actorUserId: u.id, action: "promocode.create", entityType: "PromoCode", entityId: c.id });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new AppError("TAKEN", "Такой промокод уже есть");
      throw e;
    }
    return "Промокод создан";
  });
}

async function toggleCode(id: string, active: boolean) {
  "use server";
  await act(B, async () => {
    await requireStaff("ADMIN");
    await prisma.promoCode.update({ where: { id }, data: { isActive: active } });
    return active ? "Промокод включён" : "Промокод выключен";
  });
}

export default async function Promotions({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("ADMIN");
  const sp = await searchParams;
  const [promos, codes, cats, products] = await Promise.all([
    prisma.promotion.findMany({ orderBy: { startsAt: "desc" }, include: { targetProduct: true, triggerCategory: true, triggerProduct: true } }),
    prisma.promoCode.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.catalogCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.product.findMany({ where: { status: "PUBLISHED", type: { not: "CUSTOM" } }, orderBy: [{ type: "asc" }, { name: "asc" }] }),
  ]);
  const today = shopDate();
  const now = new Date();
  return (
    <>
      <Flash sp={sp} />
      <h1 className="h1">Акции и промокоды</h1>
      <p className="text-sm muted">По умолчанию скидки не суммируются: покупатель получает одну, наибольшую, если вы явно не разрешили сочетание.</p>
      <section className="card p-4 flex flex-col gap-3">
        <h2 className="h2">Перекрёстные акции</h2>
        <ul className="flex flex-col gap-2 text-sm">
          {promos.map((p) => {
            const live = p.isActive && p.startsAt <= now && p.endsAt >= now;
            return (
              <li key={p.id} className="flex flex-wrap gap-2 items-center justify-between border-b border-linen pb-2">
                <span>
                  <b>{p.name}</b> {live ? <Badge tone="green">действует</Badge> : <Badge>не действует</Badge>} {p.isDemo && <Badge tone="amber">ТЕСТ</Badge>}
                  <span className="block muted">
                    Если в корзине {p.triggerPremium ? "премиум-букет" : p.triggerCategory ? `товар из «${p.triggerCategory.name}»` : `«${p.triggerProduct?.name}»`} → «{p.targetProduct.name}» {p.discountType === "PERCENT" ? `−${p.discountValue}%` : `−${formatRub(p.discountValue)}`}, до {p.maxPerOrder} шт. · {shopDate(p.startsAt)} — {shopDate(p.endsAt)}{p.combinableWithPromo ? " · сочетается с промокодами" : ""}
                  </span>
                </span>
                <form action={togglePromotion.bind(null, p.id, !p.isActive)}><button className="btn-secondary btn-sm">{p.isActive ? "Выключить" : "Включить"}</button></form>
              </li>
            );
          })}
        </ul>
        <details>
          <summary className="cursor-pointer font-medium">+ Новая акция</summary>
          <form action={createPromotion} className="grid gap-2 sm:grid-cols-2 mt-3">
            <label><span className="label">Название</span><input name="name" className="field" placeholder="Медведь со скидкой к премиум-букету" /></label>
            <label><span className="label">Описание для покупателя</span><input name="description" className="field" /></label>
            <label><span className="label">Условие: в корзине есть</span>
              <select name="trigger" className="field">
                <option value="premium">любой премиум-букет</option>
                {cats.map((c) => <option key={c.id} value={`cat:${c.id}`}>товар из категории «{c.name}»</option>)}
                {products.map((p) => <option key={p.id} value={`prod:${p.id}`}>товар «{p.name}»</option>)}
              </select>
            </label>
            <label><span className="label">Скидка на товар</span>
              <select name="target" className="field">{products.filter((p) => p.type !== "STANDARD").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <label><span className="label">Вид скидки</span><select name="discountType" className="field"><option value="PERCENT">Процент</option><option value="AMOUNT">Сумма, ₽</option></select></label>
            <label><span className="label">Размер</span><input name="value" className="field" inputMode="decimal" /></label>
            <label><span className="label">С</span><input type="date" name="startsAt" className="field" defaultValue={today} /></label>
            <label><span className="label">По</span><input type="date" name="endsAt" className="field" defaultValue={addDays(today, 30)} /></label>
            <label><span className="label">Макс. штук со скидкой в заказе</span><input name="maxPerOrder" className="field" inputMode="numeric" defaultValue={1} /></label>
            <label className="flex gap-2 items-center"><input type="checkbox" name="combinable" className="size-4" /> Сочетается с промокодами</label>
            <button className="btn-primary sm:col-span-2">Создать акцию</button>
          </form>
        </details>
      </section>

      <section className="card p-4 flex flex-col gap-3">
        <h2 className="h2">Промокоды</h2>
        <ul className="flex flex-col gap-2 text-sm">
          {codes.map((c) => (
            <li key={c.id} className="flex flex-wrap gap-2 items-center justify-between border-b border-linen pb-2">
              <span>
                <b className="font-mono">{c.code}</b> {c.isActive ? <Badge tone="green">активен</Badge> : <Badge>выключен</Badge>}
                <span className="block muted">
                  {c.discountType === "PERCENT" ? `−${c.discountValue}%` : c.discountType === "AMOUNT" ? `−${formatRub(c.discountValue)}` : "бесплатная доставка"}
                  {c.minOrderKop ? ` · от ${formatRub(c.minOrderKop)}` : ""} · использован {c.usesCount}{c.maxUses != null ? ` из ${c.maxUses}` : ""}{c.perPhoneLimit ? ` · ${c.perPhoneLimit} раз на телефон` : ""}
                  {c.endsAt ? ` · до ${shopDate(c.endsAt)}` : ""}
                </span>
              </span>
              <form action={toggleCode.bind(null, c.id, !c.isActive)}><button className="btn-secondary btn-sm">{c.isActive ? "Выключить" : "Включить"}</button></form>
            </li>
          ))}
        </ul>
        <details>
          <summary className="cursor-pointer font-medium">+ Новый промокод</summary>
          <form action={createCode} className="grid gap-2 sm:grid-cols-2 mt-3">
            <label><span className="label">Код</span><input name="code" className="field uppercase" /></label>
            <label><span className="label">Вид</span><select name="discountType" className="field"><option value="PERCENT">Процент</option><option value="AMOUNT">Сумма, ₽</option><option value="FREE_DELIVERY">Бесплатная доставка</option></select></label>
            <label><span className="label">Размер</span><input name="value" className="field" inputMode="decimal" /></label>
            <label><span className="label">Мин. сумма заказа, ₽</span><input name="minOrder" className="field" inputMode="decimal" /></label>
            <label><span className="label">С (необяз.)</span><input type="date" name="startsAt" className="field" /></label>
            <label><span className="label">По (необяз.)</span><input type="date" name="endsAt" className="field" /></label>
            <label><span className="label">Макс. применений (необяз.)</span><input name="maxUses" className="field" inputMode="numeric" /></label>
            <label><span className="label">На один телефон (необяз.)</span><input name="perPhone" className="field" inputMode="numeric" /></label>
            <fieldset className="sm:col-span-2"><legend className="label">Только для категорий (пусто — на всё)</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{cats.map((c) => <label key={c.id} className="flex gap-2 items-center"><input type="checkbox" name="categories" value={c.id} className="size-4" />{c.name}</label>)}</div>
            </fieldset>
            <button className="btn-primary sm:col-span-2">Создать промокод</button>
          </form>
        </details>
      </section>
    </>
  );
}
