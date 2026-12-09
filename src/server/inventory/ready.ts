import "server-only";
import { AppError } from "@/lib/errors";
import type { Tx } from "../db";

export interface StockLine {
  productId: string;
  name: string;
  quantity: number;
}

/**
 * Атомарный резерв готовых товаров (ТЗ §5.2, тест 2): условный UPDATE,
 * при нехватке — ошибка, вся транзакция откатывается. CHECK в БД — последняя линия защиты.
 */
export async function reserveStock(tx: Tx, orderId: string, lines: StockLine[], expiresAt: Date) {
  for (const l of lines) {
    const n = await tx.$executeRaw`UPDATE "ReadyInventory"
      SET "quantityReserved" = "quantityReserved" + ${l.quantity}, "updatedAt" = now()
      WHERE "productId" = ${l.productId} AND "quantityAvailable" - "quantityReserved" >= ${l.quantity}`;
    if (n !== 1) {
      throw new AppError("OUT_OF_STOCK", `«${l.name}» уже купили или сейчас оплачивают — выберите другой букет`, 409, { productId: l.productId });
    }
    await tx.reservation.create({ data: { orderId, productId: l.productId, quantity: l.quantity, expiresAt } });
  }
}

export async function releaseReservations(tx: Tx, orderId: string) {
  const rs = await tx.reservation.findMany({ where: { orderId, status: "ACTIVE" } });
  for (const r of rs) {
    await tx.$executeRaw`UPDATE "ReadyInventory" SET "quantityReserved" = GREATEST("quantityReserved" - ${r.quantity}, 0), "updatedAt" = now() WHERE "productId" = ${r.productId}`;
    await tx.reservation.update({ where: { id: r.id }, data: { status: "RELEASED" } });
  }
  return rs.length;
}

/**
 * Оплата прошла: резерв → продажа. Если резерв успели освободить (платёж пришёл поздно),
 * пытаемся списать свободный остаток; не получилось — false (заказ уйдёт в ISSUE).
 */
export async function convertReservations(tx: Tx, orderId: string, lines: StockLine[]): Promise<boolean> {
  const active = await tx.reservation.findMany({ where: { orderId, status: "ACTIVE" } });
  let ok = true;
  for (const l of lines) {
    const r = active.find((x) => x.productId === l.productId);
    if (r) {
      await tx.$executeRaw`UPDATE "ReadyInventory" SET "quantityAvailable" = "quantityAvailable" - ${r.quantity},
        "quantityReserved" = "quantityReserved" - ${r.quantity}, "updatedAt" = now() WHERE "productId" = ${r.productId}`;
      await tx.reservation.update({ where: { id: r.id }, data: { status: "CONVERTED" } });
    } else {
      const n = await tx.$executeRaw`UPDATE "ReadyInventory" SET "quantityAvailable" = "quantityAvailable" - ${l.quantity}, "updatedAt" = now()
        WHERE "productId" = ${l.productId} AND "quantityAvailable" - "quantityReserved" >= ${l.quantity}`;
      if (n !== 1) ok = false;
    }
  }
  return ok;
}

/** Продан в магазине (ТЗ §5.3). Возвращает false, если свободных экземпляров нет. */
export async function sellOffline(tx: Tx, productId: string, qty = 1): Promise<boolean> {
  const n = await tx.$executeRaw`UPDATE "ReadyInventory" SET "quantityAvailable" = "quantityAvailable" - ${qty}, "updatedAt" = now()
    WHERE "productId" = ${productId} AND "quantityAvailable" - "quantityReserved" >= ${qty}`;
  return n === 1;
}
