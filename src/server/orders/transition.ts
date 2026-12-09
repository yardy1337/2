import "server-only";
import { AppError } from "@/lib/errors";
import type { FulfillmentStatus, OrderPaymentStatus } from "@/generated/prisma/enums";
import type { Tx } from "../db";
import { checkFulfillmentTransition } from "./status";

export interface Actor {
  type: "CUSTOMER" | "STAFF" | "SYSTEM" | "PROVIDER";
  userId?: string | null;
}

/**
 * ЕДИНСТВЕННОЕ место, где меняется статус выполнения заказа.
 * Проверяет таблицу переходов, оптимистичную версию и пишет историю — в той же транзакции.
 */
export async function transitionOrder(
  tx: Tx,
  orderId: string,
  to: FulfillmentStatus,
  actor: Actor,
  opts: { note?: string; expectedVersion?: number; data?: Record<string, unknown> } = {},
) {
  const order = await lockOrder(tx, orderId);
  if (opts.expectedVersion != null && order.version !== opts.expectedVersion) {
    throw new AppError("CONFLICT", "Заказ только что изменили — обновите страницу", 409);
  }
  const err = checkFulfillmentTransition(order.fulfillmentStatus, to, {
    kind: order.kind,
    paymentStatus: order.paymentStatus,
    deliveryMethod: order.deliveryMethod,
    actor: actor.type,
  });
  if (err) throw new AppError("BAD_TRANSITION", err, 409);
  const updated = await tx.order.update({
    where: { id: orderId },
    data: {
      fulfillmentStatus: to,
      version: { increment: 1 },
      ...(to === "ISSUE" ? { statusBeforeIssue: order.fulfillmentStatus } : {}),
      ...(opts.data ?? {}),
    },
  });
  await tx.orderStatusHistory.create({
    data: { orderId, field: "FULFILLMENT", fromStatus: order.fulfillmentStatus, toStatus: to, actorType: actor.type, actorUserId: actor.userId ?? null, note: opts.note },
  });
  return updated;
}

/** Статус оплаты меняет только сервис платежей. */
export async function setPaymentStatus(tx: Tx, orderId: string, to: OrderPaymentStatus, actor: Actor, note?: string) {
  const order = await lockOrder(tx, orderId);
  if (order.paymentStatus === to) return order;
  const updated = await tx.order.update({ where: { id: orderId }, data: { paymentStatus: to, version: { increment: 1 } } });
  await tx.orderStatusHistory.create({
    data: { orderId, field: "PAYMENT", fromStatus: order.paymentStatus, toStatus: to, actorType: actor.type, actorUserId: actor.userId ?? null, note },
  });
  return updated;
}

/** SELECT … FOR UPDATE — сериализует изменения одного заказа. */
export async function lockOrder(tx: Tx, orderId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  if (rows.length === 0) throw new AppError("NOT_FOUND", "Заказ не найден", 404);
  return tx.order.findUniqueOrThrow({ where: { id: orderId } });
}
