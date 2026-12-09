import "server-only";
import { AppError } from "@/lib/errors";
import { addDays, dateOnly, dateOnlyToString, isoWeekday, shopDate, shopDateTimeToUtc } from "@/lib/time";
import { prisma, type Db, type Tx } from "../db";
import { getSettings } from "../settings";

export interface SlotView {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  method: "PICKUP" | "DELIVERY" | "BOTH";
  available: boolean;
  reason?: string;
  left: number;
  priceOverrideKop: number | null;
  note: string | null;
}

/** Создаёт слоты по шаблонам на N дней вперёд (существующие не трогает). */
export async function generateSlots(db: Db = prisma, fromDate = shopDate()) {
  const s = await getSettings(db);
  const templates = await db.deliverySlotTemplate.findMany();
  let created = 0;
  for (let i = 0; i < s.slotDaysAhead; i++) {
    const date = addDays(fromDate, i);
    const wd = isoWeekday(date);
    for (const t of templates.filter((x) => x.weekday === wd)) {
      const r = await db.deliverySlot.createMany({
        data: [{ date: dateOnly(date), startTime: t.startTime, endTime: t.endTime, method: t.method, capacity: t.capacity }],
        skipDuplicates: true,
      });
      created += r.count;
    }
  }
  return created;
}

export async function listSlots(date: string, method: "PICKUP" | "DELIVERY", minPrepMinutes?: number): Promise<SlotView[]> {
  const s = await getSettings();
  const prep = minPrepMinutes ?? s.minPrepMinutes;
  const rows = await prisma.deliverySlot.findMany({
    where: { date: dateOnly(date), method: { in: [method, "BOTH"] } },
    orderBy: { startTime: "asc" },
  });
  const earliest = Date.now() + prep * 60000;
  return rows.map((r) => {
    const left = r.capacity - r.bookedCount;
    let reason: string | undefined;
    if (!r.isEnabled) reason = "Недоступен";
    else if (left <= 0) reason = "Занят";
    else if (shopDateTimeToUtc(date, r.endTime).getTime() < earliest) reason = "Не успеем подготовить";
    return {
      id: r.id, date: dateOnlyToString(r.date), startTime: r.startTime, endTime: r.endTime, method: r.method,
      available: !reason, reason, left: Math.max(0, left), priceOverrideKop: r.priceOverrideKop, note: r.note,
    };
  });
}

/** Атомарная бронь места в интервале (тест 11). */
export async function bookSlot(tx: Tx, slotId: string, date: string, method: "PICKUP" | "DELIVERY", prepMinutes: number) {
  const slot = await tx.deliverySlot.findUnique({ where: { id: slotId } });
  if (!slot || dateOnlyToString(slot.date) !== date || (slot.method !== "BOTH" && slot.method !== method)) {
    throw new AppError("SLOT_INVALID", "Выбранный интервал не подходит — выберите другой");
  }
  if (shopDateTimeToUtc(date, slot.endTime).getTime() < Date.now() + prepMinutes * 60000) {
    throw new AppError("SLOT_TOO_SOON", "К этому времени не успеем подготовить заказ — выберите интервал позже");
  }
  const n = await tx.$executeRaw`UPDATE "DeliverySlot" SET "bookedCount" = "bookedCount" + 1
    WHERE id = ${slotId} AND "isEnabled" AND "bookedCount" < capacity`;
  if (n !== 1) throw new AppError("SLOT_FULL", "Этот интервал уже занят — выберите другой");
  return slot;
}

export async function releaseSlotForOrder(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  if (!o.deliverySlotId || o.slotReleased) return;
  await tx.$executeRaw`UPDATE "DeliverySlot" SET "bookedCount" = GREATEST("bookedCount" - 1, 0) WHERE id = ${o.deliverySlotId}`;
  await tx.order.update({ where: { id: orderId }, data: { slotReleased: true } });
}
