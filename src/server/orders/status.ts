import type { FulfillmentStatus, OrderKind, OrderPaymentStatus } from "@/generated/prisma/enums";

export const FULFILLMENT_LABEL_CUSTOMER: Record<FulfillmentStatus, string> = {
  NEW: "Заказ принят",
  PENDING_APPROVAL: "Проверяем наличие",
  CHANGES_PROPOSED: "Ждём вашего ответа",
  AWAITING_PAYMENT: "Можно оплачивать",
  CONFIRMED: "Оплачено",
  ASSEMBLING: "Собираем букет",
  READY: "Букет готов",
  OUT_FOR_DELIVERY: "Передали курьеру",
  DELIVERED: "Доставлено",
  PICKED_UP: "Получено",
  CANCELLED: "Заказ отменён",
  ISSUE: "Уточняем детали — магазин свяжется с вами",
};

export const FULFILLMENT_LABEL_STAFF: Record<FulfillmentStatus, string> = {
  NEW: "Новый",
  PENDING_APPROVAL: "Ждёт подтверждения",
  CHANGES_PROPOSED: "Предложены изменения",
  AWAITING_PAYMENT: "Ждёт оплаты",
  CONFIRMED: "Оплачен",
  ASSEMBLING: "Собирается",
  READY: "Готов",
  OUT_FOR_DELIVERY: "В доставке",
  DELIVERED: "Доставлен",
  PICKED_UP: "Выдан",
  CANCELLED: "Отменён",
  ISSUE: "Проблема",
};

export const PAYMENT_LABEL: Record<OrderPaymentStatus, string> = {
  NOT_REQUIRED_YET: "Оплата не выставлена",
  PENDING: "Ожидает оплаты",
  SUCCEEDED: "Оплачено",
  FAILED: "Ошибка оплаты",
  EXPIRED: "Срок оплаты истёк",
  REFUND_PENDING: "Оформляется возврат",
  REFUNDED: "Деньги возвращены",
  PARTIALLY_REFUNDED: "Частичный возврат",
};

export const FINAL_STATUSES: FulfillmentStatus[] = ["DELIVERED", "PICKED_UP", "CANCELLED"];

type Actor = "CUSTOMER" | "STAFF" | "SYSTEM" | "PROVIDER";

interface Ctx {
  kind: OrderKind;
  paymentStatus: OrderPaymentStatus;
  deliveryMethod: "PICKUP" | "DELIVERY";
  actor: Actor;
}

const PAID: OrderPaymentStatus[] = ["SUCCEEDED", "REFUND_PENDING", "PARTIALLY_REFUNDED"];

/**
 * Таблица допустимых переходов статуса выполнения (docs/order-flows.md §3).
 * Возвращает null, если переход разрешён, иначе — причину отказа.
 */
export function checkFulfillmentTransition(from: FulfillmentStatus, to: FulfillmentStatus, c: Ctx): string | null {
  const staff = c.actor === "STAFF";
  const system = c.actor === "SYSTEM" || c.actor === "PROVIDER";
  const paid = PAID.includes(c.paymentStatus);
  if (FINAL_STATUSES.includes(from)) return "Заказ уже завершён";
  if (from === to && !(from === "CHANGES_PROPOSED" && staff)) return "Заказ уже в этом статусе";

  if (to === "ISSUE") return staff || system ? null : "Недоступно";
  if (from === "ISSUE") {
    // Ручное урегулирование: продавец возвращает заказ в рабочий статус или отменяет
    return staff ? null : "Недоступно";
  }

  switch (to) {
    case "PENDING_APPROVAL":
      if (from === "NEW" && system) return null;
      if (from === "CHANGES_PROPOSED" && (c.actor === "CUSTOMER" || staff)) return null;
      return "Недопустимый переход";
    case "AWAITING_PAYMENT":
      if (from === "NEW" && system && c.kind === "READY_ONLY") return null;
      if (from === "PENDING_APPROVAL" && staff) return null;
      if (from === "CHANGES_PROPOSED" && c.actor === "CUSTOMER") return null;
      return "Недопустимый переход";
    case "CHANGES_PROPOSED":
      if ((from === "PENDING_APPROVAL" || from === "CHANGES_PROPOSED") && staff) return null;
      return "Предложить изменения можно только до оплаты";
    case "CONFIRMED":
      return from === "AWAITING_PAYMENT" && system && paid ? null : "Статус «Оплачен» ставится только по подтверждению платежа";
    case "ASSEMBLING":
      if (!paid) return "Нельзя собирать неоплаченный заказ";
      return from === "CONFIRMED" && staff ? null : "Недопустимый переход";
    case "READY":
      if (!paid) return "Нельзя отметить готовым неоплаченный заказ";
      if (from === "AWAITING_PAYMENT" && system && c.kind === "READY_ONLY") return null;
      return (from === "ASSEMBLING" || from === "CONFIRMED") && staff ? null : "Недопустимый переход";
    case "OUT_FOR_DELIVERY":
      if (c.deliveryMethod !== "DELIVERY") return "Это самовывоз";
      return from === "READY" && staff ? null : "Недопустимый переход";
    case "DELIVERED":
      return from === "OUT_FOR_DELIVERY" && staff ? null : "Недопустимый переход";
    case "PICKED_UP":
      if (c.deliveryMethod !== "PICKUP") return "Это доставка";
      return from === "READY" && staff ? null : "Недопустимый переход";
    case "CANCELLED":
      if (c.actor === "CUSTOMER") {
        if (paid) return "Отмена оплаченного заказа — через запрос в магазин";
        return ["NEW", "PENDING_APPROVAL", "CHANGES_PROPOSED", "AWAITING_PAYMENT"].includes(from) ? null : "Недоступно";
      }
      if (paid && c.paymentStatus !== "REFUND_PENDING") return "Оплаченный заказ отменяется вместе с возвратом денег";
      return null;
    default:
      return "Недопустимый переход";
  }
}

/** Действия продавца, доступные из статуса (для кнопок в админке). */
export function staffNextStatuses(from: FulfillmentStatus, c: Omit<Ctx, "actor">): FulfillmentStatus[] {
  const all: FulfillmentStatus[] = ["ASSEMBLING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "PICKED_UP", "ISSUE"];
  return all.filter((to) => checkFulfillmentTransition(from, to, { ...c, actor: "STAFF" }) === null);
}
