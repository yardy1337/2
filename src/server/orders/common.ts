import "server-only";
import { hmac, sha256 } from "@/lib/tokens";
import type { Tx } from "../db";
import { releaseReservations, type StockLine } from "../inventory/ready";
import { releaseSlotForOrder } from "../delivery/slots";
import { notifyCustomer } from "../notifications";
import { transitionOrder, type Actor } from "./transition";

export interface ItemSnapshot {
  name: string;
  slug?: string;
  imageKey?: string | null;
  composition?: string;
  breakdown?: { kind: string; name: string; quantity: number; unitPriceKop: number; totalKop: number }[];
  selectedColors?: string[];
  selectedVariants?: Record<string, string>;
  tracksStock?: boolean;
  isDemo?: boolean;
}

export function formatOrderNumber(n: number) {
  return "Н-" + String(n).padStart(6, "0");
}

/**
 * Токен доступа покупателя к заказу выводится из клиентского ключа идемпотентности
 * (случайные ≥128 бит на устройстве) и серверного секрета. Повтор запроса возвращает тот же токен;
 * в БД хранится только SHA-256 токена.
 */
export function deriveAccessToken(idempotencyKey: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) throw new Error("SESSION_SECRET не задан или слишком короткий");
  return hmac(secret, "order-access:" + idempotencyKey);
}

export function tokenHash(token: string) {
  return sha256(token);
}

export async function stockLinesForOrder(tx: Tx, orderId: string): Promise<StockLine[]> {
  const items = await tx.orderItem.findMany({ where: { orderId } });
  const map = new Map<string, StockLine>();
  for (const i of items) {
    const snap = i.snapshot as unknown as ItemSnapshot;
    if (!i.productId || !snap.tracksStock) continue;
    const ex = map.get(i.productId);
    if (ex) ex.quantity += i.quantity;
    else map.set(i.productId, { productId: i.productId, name: snap.name, quantity: i.quantity });
  }
  return [...map.values()];
}

export async function releasePromo(tx: Tx, orderId: string) {
  const reds = await tx.promoRedemption.findMany({ where: { orderId, isActive: true } });
  for (const r of reds) {
    await tx.promoRedemption.update({ where: { id: r.id }, data: { isActive: false } });
    await tx.$executeRaw`UPDATE "PromoCode" SET "usesCount" = GREATEST("usesCount" - 1, 0) WHERE id = ${r.promoCodeId}`;
  }
}

/** Отмена: статус + освобождение резервов, слота, промокода + уведомление. */
export async function cancelOrderTx(tx: Tx, orderId: string, actor: Actor, reason: string) {
  const o = await transitionOrder(tx, orderId, "CANCELLED", actor, { note: reason, data: actor.type === "STAFF" ? { rejectReason: reason } : {} });
  await releaseReservations(tx, orderId);
  await releaseSlotForOrder(tx, orderId);
  await releasePromo(tx, orderId);
  await notifyCustomer(tx, "ORDER_CANCELLED", "Заказ отменён" + (reason ? `: ${reason}` : ""), orderId);
  return o;
}
