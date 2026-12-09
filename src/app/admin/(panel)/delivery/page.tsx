import Link from "next/link";
import { prisma } from "@/server/db";
import { requireStaff, requireStaffPage } from "@/server/auth/session";
import { act, bool, int, kop, str } from "@/server/http/action";
import { audit } from "@/server/audit";
import { generateSlots } from "@/server/delivery/slots";
import { getSettings } from "@/server/settings";
import { AppError } from "@/lib/errors";
import { kopToRubString } from "@/lib/money";
import { addDays, dateOnly, formatDateRu, shopDate } from "@/lib/time";
import { Flash, one, type SP } from "@/components/admin/flash";

export const metadata = { title: "Доставка и интервалы" };
const WD = ["", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

async function saveSettings(fd: FormData) {
  "use server";
  await act("/admin/delivery", async () => {
    const u = await requireStaff("ADMIN");
    await prisma.settings.update({ where: { id: 1 }, data: { deliveryBasePriceKop: kop(fd, "base"), deliveryZoneText: str(fd, "zone"), minPrepMinutes: int(fd, "prep", 60), slotDaysAhead: Math.min(60, Math.max(1, int(fd, "days", 14))) } });
    await audit(prisma, { actorUserId: u.id, action: "settings.delivery", entityType: "Settings", entityId: "1" });
    return "Настройки доставки сохранены";
  });
}

async function addTemplate(fd: FormData) {
  "use server";
  await act("/admin/delivery", async () => {
    await requireStaff("ADMIN");
    const days = fd.getAll("weekday").map(Number).filter((d) => d >= 1 && d <= 7);
    const s = str(fd, "start"), e = str(fd, "end");
    if (!days.length || !TIME.test(s) || !TIME.test(e) || s >= e) throw new AppError("BAD", "Проверьте дни и время интервала");
    await prisma.deliverySlotTemplate.createMany({ data: days.map((weekday) => ({ weekday, startTime: s, endTime: e, capacity: int(fd, "capacity", 4), method: (str(fd, "method") || "BOTH") as "BOTH" })) });
    const n = await generateSlots();
    return `Шаблон добавлен, создано интервалов: ${n}`;
  });
}

async function deleteTemplate(id: string) {
  "use server";
  await act("/admin/delivery", async () => {
    await requireStaff("ADMIN");
    await prisma.deliverySlotTemplate.delete({ where: { id } });
    return "Шаблон удалён (уже созданные интервалы не изменились)";
  });
}

async function generate() {
  "use server";
  await act("/admin/delivery", async () => {
    await requireStaff("ADMIN");
    return `Создано интервалов: ${await generateSlots()}`;
  });
}

async function saveSlot(id: string, date: string, fd: FormData) {
  "use server";
  await act(`/admin/delivery?date=${date}`, async () => {
    const u = await requireStaff("ADMIN");
    const slot = await prisma.deliverySlot.findUniqueOrThrow({ where: { id } });
    const capacity = int(fd, "capacity");
    if (capacity < slot.bookedCount) throw new AppError("LOW", `Уже занято ${slot.bookedCount} — меньше поставить нельзя`);
    await prisma.deliverySlot.update({ where: { id }, data: { capacity, isEnabled: bool(fd, "isEnabled"), note: str(fd, "note") || null, priceOverrideKop: str(fd, "price") ? kop(fd, "price") : null } });
    await audit(prisma, { actorUserId: u.id, action: "slot.update", entityType: "DeliverySlot", entityId: id, diff: { capacity } });
    return "Интервал сохранён";
  });
}

async function addSlot(date: string, fd: FormData) {
  "use server";
  await act(`/admin/delivery?date=${date}`, async () => {
    await requireStaff("ADMIN");
    const s = str(fd, "start"), e = str(fd, "end");
    if (!TIME.test(s) || !TIME.test(e) || s >= e) throw new AppError("BAD", "Проверьте время");
    try {
      await prisma.deliverySlot.create({ data: { date: dateOnly(date), startTime: s, endTime: e, capacity: int(fd, "capacity", 4), note: str(fd, "note") || null } });
    } catch {
      throw new AppError("EXISTS", "Такой интервал уже есть");
    }
    return "Интервал добавлен";
  });
}

export default async function Delivery({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("ADMIN");
  const sp = await searchParams;
  const today = shopDate();
  const date = one(sp.date) ?? today;
  const [s, templates, slots] = await Promise.all([
    getSettings(),
    prisma.deliverySlotTemplate.findMany({ orderBy: [{ weekday: "asc" }, { startTime: "asc" }] }),
    prisma.deliverySlot.findMany({ where: { date: dateOnly(date) }, orderBy: { startTime: "asc" } }),
  ]);
  return (
    <>
      <Flash sp={sp} />
      <h1 className="h1">Доставка и интервалы</h1>
      <form action={saveSettings} className="card p-4 grid gap-2 sm:grid-cols-4 items-end">
        <label><span className="label">Доставка, ₽</span><input name="base" className="field" inputMode="decimal" defaultValue={kopToRubString(s.deliveryBasePriceKop)} /></label>
        <label><span className="label">Мин. подготовка, мин</span><input name="prep" className="field" inputMode="numeric" defaultValue={s.minPrepMinutes} /></label>
        <label><span className="label">Дней для выбора</span><input name="days" className="field" inputMode="numeric" defaultValue={s.slotDaysAhead} /></label>
        <label className="sm:col-span-4"><span className="label">Территория обслуживания (для покупателя)</span><input name="zone" className="field" defaultValue={s.deliveryZoneText} /></label>
        <button className="btn-primary sm:col-span-4">Сохранить</button>
      </form>

      <section className="card p-4 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2 items-center">
          <h2 className="h2 mr-auto">Интервалы на {formatDateRu(date)}</h2>
          <Link className="btn-ghost btn-sm" href={`/admin/delivery?date=${addDays(date, -1)}`}>←</Link>
          <form className="flex gap-1"><input type="date" name="date" defaultValue={date} className="field !min-h-10" /><button className="btn-secondary btn-sm">Показать</button></form>
          <Link className="btn-ghost btn-sm" href={`/admin/delivery?date=${addDays(date, 1)}`}>→</Link>
        </div>
        {slots.length === 0 && <p className="muted text-sm">Интервалов нет. Добавьте вручную или создайте по шаблонам.</p>}
        {slots.map((sl) => (
          <form key={sl.id} action={saveSlot.bind(null, sl.id, date)} className="grid grid-cols-2 sm:grid-cols-[120px_100px_110px_1fr_auto_auto] gap-2 items-center text-sm">
            <span className="font-medium">{sl.startTime}–{sl.endTime}</span>
            <span className={sl.bookedCount >= sl.capacity ? "text-danger" : ""}>занято {sl.bookedCount}</span>
            <label className="flex items-center gap-1">из <input name="capacity" className="field !min-h-10 !w-16" inputMode="numeric" defaultValue={sl.capacity} /></label>
            <div className="flex gap-1 col-span-2 sm:col-span-1">
              <input name="note" className="field !min-h-10" placeholder="Примечание (праздник…)" defaultValue={sl.note ?? ""} />
              <input name="price" className="field !min-h-10 !w-28" placeholder="Цена дост., ₽" defaultValue={sl.priceOverrideKop != null ? kopToRubString(sl.priceOverrideKop) : ""} inputMode="decimal" />
            </div>
            <label className="flex gap-1 items-center"><input type="checkbox" name="isEnabled" defaultChecked={sl.isEnabled} className="size-4" /> открыт</label>
            <button className="btn-secondary btn-sm">OK</button>
          </form>
        ))}
        <form action={addSlot.bind(null, date)} className="flex flex-wrap gap-2 items-end pt-2 border-t border-linen">
          <label><span className="label">С</span><input type="time" name="start" className="field !min-h-10" /></label>
          <label><span className="label">До</span><input type="time" name="end" className="field !min-h-10" /></label>
          <label><span className="label">Заказов</span><input name="capacity" className="field !min-h-10 !w-20" defaultValue={4} /></label>
          <input name="note" className="field !min-h-10 !w-48" placeholder="Примечание" />
          <button className="btn-secondary btn-sm">Добавить интервал</button>
        </form>
      </section>

      <section className="card p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2"><h2 className="h2 mr-auto">Шаблон недели</h2><form action={generate}><button className="btn-secondary btn-sm">Создать интервалы на {s.slotDaysAhead} дн.</button></form></div>
        <div className="grid grid-cols-1 sm:grid-cols-7 gap-2 text-sm">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <div key={d} className="rounded-xl bg-sand p-2">
              <p className="font-medium">{WD[d]}</p>
              {templates.filter((t) => t.weekday === d).map((t) => (
                <form key={t.id} action={deleteTemplate.bind(null, t.id)} className="flex justify-between items-center">
                  <span>{t.startTime}–{t.endTime} · {t.capacity}</span><button className="text-danger" aria-label="Удалить">×</button>
                </form>
              ))}
            </div>
          ))}
        </div>
        <form action={addTemplate} className="flex flex-wrap gap-2 items-end">
          <fieldset className="flex gap-2 text-sm">{[1, 2, 3, 4, 5, 6, 7].map((d) => <label key={d} className="flex gap-1 items-center"><input type="checkbox" name="weekday" value={d} defaultChecked className="size-4" />{WD[d]}</label>)}</fieldset>
          <label><span className="label">С</span><input type="time" name="start" className="field !min-h-10" /></label>
          <label><span className="label">До</span><input type="time" name="end" className="field !min-h-10" /></label>
          <label><span className="label">Заказов</span><input name="capacity" className="field !min-h-10 !w-20" defaultValue={4} /></label>
          <button className="btn-secondary btn-sm">Добавить в шаблон</button>
        </form>
      </section>
    </>
  );
}
