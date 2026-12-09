import "server-only";
import type { Db } from "../db";
import type { Prisma } from "@/generated/prisma/client";

export type StaffEventType =
  | "ORDER_CREATED"
  | "ORDER_PAID"
  | "PROPOSAL_ANSWERED"
  | "CANCEL_REQUESTED"
  | "PAYMENT_FAILED"
  | "ORDER_ISSUE"
  | "CUSTOM_REQUEST";

export type CustomerEventType =
  | "ORDER_CREATED"
  | "ORDER_CONFIRMED"
  | "CHANGES_PROPOSED"
  | "PAYMENT_AVAILABLE"
  | "PAYMENT_SUCCEEDED"
  | "ORDER_READY"
  | "OUT_FOR_DELIVERY"
  | "ORDER_COMPLETED"
  | "ORDER_CANCELLED"
  | "REFUND";

/**
 * Все события хранятся в БД (источник правды, ТЗ §13). Каналы доставки
 * (колокольчик в админке, Telegram) читают отсюда.
 */
export async function notifyStaff(db: Db, type: StaffEventType, title: string, orderId?: string, payload?: Prisma.InputJsonValue) {
  const telegramOn = !!process.env.TELEGRAM_BOT_TOKEN;
  await db.notification.create({
    data: {
      audience: "STAFF",
      type,
      title,
      orderId,
      payload,
      deliveries: { create: [{ channel: "ADMIN_UI", status: "SENT", sentAt: new Date() }, ...(telegramOn ? [{ channel: "TELEGRAM" as const }] : [])] },
    },
  });
}

/** Уведомления покупателю: в MVP показываются на странице заказа (лента событий). */
export async function notifyCustomer(db: Db, type: CustomerEventType, title: string, orderId: string) {
  await db.notification.create({
    data: { audience: "CUSTOMER", type, title, orderId, deliveries: { create: [{ channel: "ADMIN_UI", status: "SENT", sentAt: new Date() }] } },
  });
}
