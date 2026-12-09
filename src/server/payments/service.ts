import "server-only";
import { AppError } from "@/lib/errors";
import { randomToken } from "@/lib/tokens";
import { prisma, type Tx } from "../db";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { notifyCustomer, notifyStaff } from "../notifications";
import { convertReservations, releaseReservations, reserveStock } from "../inventory/ready";
import { lockOrder, setPaymentStatus, transitionOrder } from "../orders/transition";
import { cancelOrderTx, formatOrderNumber, stockLinesForOrder, type ItemSnapshot } from "../orders/common";
import { getProvider } from "./index";
import type { ProviderPayment, Receipt } from "./provider";
import type { Prisma } from "@/generated/prisma/client";

/** Позиции чека 54-ФЗ: сумма позиций строго равна сумме платежа. */
export function buildReceiptItems(
  items: { quantity: number; lineTotalKop: number; snapshot: unknown }[],
  deliveryPriceKop: number,
): Receipt["items"] {
  const out: Receipt["items"] = [];
  for (const i of items) {
    if (i.lineTotalKop <= 0) continue;
    const name = (i.snapshot as ItemSnapshot).name;
    const per = Math.floor(i.lineTotalKop / i.quantity);
    const rest = i.lineTotalKop - per * i.quantity;
    if (rest === 0) out.push({ description: name, quantity: i.quantity, amountKop: per });
    else {
      if (i.quantity > 1) out.push({ description: name, quantity: i.quantity - 1, amountKop: per });
      out.push({ description: name, quantity: 1, amountKop: per + rest });
    }
  }
  if (deliveryPriceKop > 0) out.push({ description: "Доставка", quantity: 1, amountKop: deliveryPriceKop });
  return out;
}

async function lockPayment(tx: Tx, paymentId: string) {
  await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
  return tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
}

/**
 * Создать (или вернуть действующий) платёж по заказу. Только для AWAITING_PAYMENT.
 * Деньги не списываются до подтверждения продавцом — это обеспечивает статус заказа.
 */
export async function createPaymentForOrder(orderId: string): Promise<string> {
  await syncOrderPayments(orderId);
  const provider = getProvider();
  const settings = await getSettings();
  const prep = await prisma.$transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (o.fulfillmentStatus !== "AWAITING_PAYMENT") throw new AppError("NOT_PAYABLE", "Этот заказ сейчас нельзя оплатить", 409);
    if (["SUCCEEDED", "REFUND_PENDING", "REFUNDED", "PARTIALLY_REFUNDED"].includes(o.paymentStatus)) throw new AppError("ALREADY_PAID", "Заказ уже оплачен", 409);
    if (!o.isPriceFinal || o.totalKop <= 0) throw new AppError("PRICE_NOT_FINAL", "Цена ещё не согласована", 409);
    const live = await tx.payment.findFirst({ where: { orderId, status: "PENDING" } });
    if (live) {
      if (live.confirmationUrl) return { existingUrl: live.confirmationUrl };
      throw new AppError("PAYMENT_IN_PROGRESS", "Платёж создаётся — обновите страницу через минуту", 409);
    }
    // Резерв готовых позиций: докупаем недостающий (например, после истечения прошлого)
    const stock = await stockLinesForOrder(tx, orderId);
    const active = await tx.reservation.findMany({ where: { orderId, status: "ACTIVE" } });
    const minutes = o.kind === "READY_ONLY" ? settings.reservationMinutes : settings.approvedPaymentHours * 60;
    const missing = stock.filter((s) => !active.some((a) => a.productId === s.productId));
    if (missing.length) await reserveStock(tx, orderId, missing, new Date(Date.now() + minutes * 60000));
    const expiresAt = o.kind === "READY_ONLY" ? new Date(Date.now() + settings.reservationMinutes * 60000) : new Date(Date.now() + 24 * 3600000);
    const payment = await tx.payment.create({
      data: { orderId, provider: provider.id, amountKop: o.totalKop, idempotencyKey: randomToken(24), isTest: provider.isTest, expiresAt },
    });
    await setPaymentStatus(tx, orderId, "PENDING", { type: "SYSTEM" });
    const items = await tx.orderItem.findMany({ where: { orderId } });
    return { payment, order: o, receipt: { customerPhone: o.customerPhone, items: buildReceiptItems(items, o.deliveryPriceKop) } };
  });
  if ("existingUrl" in prep) return prep.existingUrl!;

  const { payment, order, receipt } = prep;
  const token = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { idempotencyKey: true } });
  try {
    const r = await provider.createPayment({
      paymentId: payment.id,
      orderId,
      amountKop: payment.amountKop,
      description: `Заказ ${formatOrderNumber(order.number)} — «${settings.shopName}»`,
      idempotencyKey: payment.idempotencyKey,
      returnUrl: `${process.env.APP_URL}/order/return?p=${payment.id}`,
      receipt,
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { externalId: r.externalId, confirmationUrl: r.confirmationUrl } });
    void token;
    return r.confirmationUrl;
  } catch (e) {
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
      await setPaymentStatus(tx, orderId, "FAILED", { type: "SYSTEM" }, "Не удалось создать платёж у провайдера");
    });
    console.error("createPayment failed", e);
    throw new AppError("PROVIDER_ERROR", "Платёжный сервис временно недоступен. Попробуйте ещё раз через минуту.", 502);
  }
}

/** Применить статус, полученный ОТ ПРОВАЙДЕРА (не от браузера покупателя). */
export async function applyProviderPayment(paymentId: string, pp: ProviderPayment, opts: { expired?: boolean } = {}) {
  if (pp.status === "pending") {
    await prisma.payment.update({ where: { id: paymentId }, data: { lastCheckedAt: new Date() } });
    return "pending";
  }
  return prisma.$transaction(async (tx) => {
    const pay0 = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const order = await lockOrder(tx, pay0.orderId);
    const pay = await lockPayment(tx, paymentId);
    const no = formatOrderNumber(order.number);
    if (pp.status === "succeeded") {
      if (pay.status === "SUCCEEDED") return "duplicate";
      if (pp.amountKop !== pay.amountKop || (pp.metadataOrderId && pp.metadataOrderId !== order.id)) {
        await tx.payment.update({ where: { id: pay.id }, data: { status: "SUCCEEDED", paidAt: pp.paidAt ?? new Date(), lastCheckedAt: new Date() } });
        await setPaymentStatus(tx, order.id, "SUCCEEDED", { type: "PROVIDER" }, "Сумма или заказ не совпадают");
        await moveToIssue(tx, order.id, order.fulfillmentStatus, `Оплата не совпадает с заказом: получено ${pp.amountKop} коп., ожидалось ${pay.amountKop}`);
        return "mismatch";
      }
      await tx.payment.update({ where: { id: pay.id }, data: { status: "SUCCEEDED", paidAt: pp.paidAt ?? new Date(), lastCheckedAt: new Date() } });
      await setPaymentStatus(tx, order.id, "SUCCEEDED", { type: "PROVIDER" });
      if (order.fulfillmentStatus !== "AWAITING_PAYMENT" || pay.amountKop !== order.totalKop) {
        await moveToIssue(tx, order.id, order.fulfillmentStatus, "Оплата пришла на заказ, который уже нельзя оплачивать (отменён или изменён) — нужен возврат или ручное урегулирование");
        return "issue";
      }
      const ok = await convertReservations(tx, order.id, await stockLinesForOrder(tx, order.id));
      if (!ok) {
        await moveToIssue(tx, order.id, order.fulfillmentStatus, "Оплата прошла, но готовый букет уже продан — предложите замену или оформите возврат");
        return "issue";
      }
      await transitionOrder(tx, order.id, order.kind === "READY_ONLY" ? "READY" : "CONFIRMED", { type: "PROVIDER" }, { note: "Оплата подтверждена провайдером" });
      await notifyStaff(tx, "ORDER_PAID", `Заказ ${no} оплачен`, order.id);
      await notifyCustomer(tx, "PAYMENT_SUCCEEDED", `Оплата заказа ${no} получена`, order.id);
      return "succeeded";
    }
    // canceled / отказ
    if (pay.status !== "PENDING") return "duplicate";
    const expired = opts.expired ?? (pay.expiresAt != null && pay.expiresAt < new Date());
    await tx.payment.update({ where: { id: pay.id }, data: { status: expired ? "EXPIRED" : "FAILED", lastCheckedAt: new Date() } });
    if (order.paymentStatus === "PENDING") await setPaymentStatus(tx, order.id, expired ? "EXPIRED" : "FAILED", { type: "PROVIDER" });
    if (order.kind === "READY_ONLY") await releaseReservations(tx, order.id);
    if (order.fulfillmentStatus === "AWAITING_PAYMENT") {
      await notifyStaff(tx, "PAYMENT_FAILED", `Заказ ${no}: оплата не прошла`, order.id);
    }
    return "failed";
  });
}

async function moveToIssue(tx: Tx, orderId: string, current: string, note: string) {
  if (!["DELIVERED", "PICKED_UP", "CANCELLED", "ISSUE"].includes(current)) {
    await transitionOrder(tx, orderId, "ISSUE", { type: "PROVIDER" }, { note });
  } else {
    await tx.orderStatusHistory.create({ data: { orderId, field: "FULFILLMENT", fromStatus: current, toStatus: current, actorType: "PROVIDER", note } });
  }
  await notifyStaff(tx, "ORDER_ISSUE", note, orderId);
}

export async function syncPayment(paymentId: string) {
  const p = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (!p.externalId) return "no-external-id";
  const provider = getProvider(p.provider);
  const pp = await provider.getPayment(p.externalId);
  return applyProviderPayment(p.id, pp);
}

export async function syncOrderPayments(orderId: string) {
  const live = await prisma.payment.findMany({ where: { orderId, status: "PENDING" } });
  for (const p of live) {
    try {
      await syncPayment(p.id);
    } catch (e) {
      console.error("syncPayment failed", p.id, e);
    }
  }
  const pendingRefunds = await prisma.refund.findMany({ where: { payment: { orderId }, status: "PENDING" } });
  for (const r of pendingRefunds) await syncRefund(r.id).catch((e) => console.error("syncRefund", e));
}

/**
 * Отменить живой платёж (покупатель отменяет заказ). true — живых платежей не осталось.
 * Если провайдер не даёт отменить — false: ждём его финального статуса.
 */
export async function cancelLivePayment(orderId: string): Promise<boolean> {
  const live = await prisma.payment.findMany({ where: { orderId, status: "PENDING" } });
  for (const p of live) {
    if (!p.externalId) {
      await prisma.payment.update({ where: { id: p.id }, data: { status: "CANCELED" } });
      continue;
    }
    const provider = getProvider(p.provider);
    const before = await provider.getPayment(p.externalId);
    if (before.status === "succeeded") {
      await applyProviderPayment(p.id, before);
      return false;
    }
    if (before.status === "pending" && !(await provider.cancelPayment(p.externalId))) return false;
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({ where: { id: p.id }, data: { status: "CANCELED", lastCheckedAt: new Date() } });
      await setPaymentStatus(tx, orderId, "EXPIRED", { type: "SYSTEM" }, "Платёж отменён");
    });
  }
  return true;
}

/** Обработка уведомления провайдера: подлинность → идемпотентность → повторный запрос статуса. */
export async function handleWebhook(providerId: string, rawBody: string, headers: Headers, ip: string | null) {
  const provider = getProvider(providerId);
  const ev = await provider.verifyWebhook(rawBody, headers, ip);
  if (!ev) return { status: 400 as const, result: "rejected" };
  let eventRow;
  try {
    eventRow = await prisma.paymentEvent.create({ data: { provider: provider.id, eventId: ev.eventId, payload: JSON.parse(rawBody) as Prisma.InputJsonValue } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { status: 200 as const, result: "duplicate" };
    throw e;
  }
  const payment = await prisma.payment.findUnique({ where: { provider_externalId: { provider: provider.id, externalId: ev.externalId } } });
  let result = "unknown-payment";
  if (payment) {
    if (ev.kind === "refund") {
      const rs = await prisma.refund.findMany({ where: { paymentId: payment.id, status: "PENDING" } });
      for (const r of rs) await syncRefund(r.id);
      result = "refunds-synced";
    } else {
      result = await syncPayment(payment.id);
    }
  }
  await prisma.paymentEvent.update({ where: { id: eventRow.id }, data: { processedAt: new Date(), result, paymentId: payment?.id } });
  return { status: 200 as const, result };
}

/**
 * Фоновая задача (раз в минуту): истёкшие платежи и резервы.
 * Резерв освобождается только после проверки статуса у провайдера (ТЗ §5.2).
 */
export async function expireStale(now = new Date()) {
  const stats = { paymentsChecked: 0, reservationsReleased: 0, ordersCancelled: 0 };
  const stalePayments = await prisma.payment.findMany({ where: { status: "PENDING", expiresAt: { lt: now } } });
  for (const p of stalePayments) {
    stats.paymentsChecked++;
    try {
      if (!p.externalId) {
        await prisma.payment.update({ where: { id: p.id }, data: { status: "EXPIRED" } });
        continue;
      }
      const provider = getProvider(p.provider);
      const pp = await provider.getPayment(p.externalId);
      if (pp.status === "succeeded") await applyProviderPayment(p.id, pp);
      else if (pp.status === "canceled") await applyProviderPayment(p.id, pp, { expired: true });
      else if (await provider.cancelPayment(p.externalId)) await applyProviderPayment(p.id, { ...pp, status: "canceled" }, { expired: true });
    } catch (e) {
      console.error("expireStale payment", p.id, e);
    }
  }
  const staleRes = await prisma.reservation.findMany({ where: { status: "ACTIVE", expiresAt: { lt: now } }, select: { orderId: true }, distinct: ["orderId"] });
  for (const { orderId } of staleRes) {
    const live = await prisma.payment.count({ where: { orderId, status: "PENDING" } });
    if (live > 0) continue; // ждём финального статуса платежа
    await prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const n = await tx.reservation.count({ where: { orderId, status: "ACTIVE", expiresAt: { lt: now } } });
      if (n === 0) return;
      stats.reservationsReleased += await releaseReservations(tx, orderId);
      const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
      if (o.paymentStatus === "PENDING") await setPaymentStatus(tx, orderId, "EXPIRED", { type: "SYSTEM" }, "Время резерва истекло");
    });
  }
  // Неоплаченные заказы, дата получения которых прошла, — отменяем
  const today = new Date(now.toISOString().slice(0, 10) + "T00:00:00Z");
  const overdue = await prisma.order.findMany({ where: { fulfillmentStatus: "AWAITING_PAYMENT", deliveryDate: { lt: today }, paymentStatus: { notIn: ["SUCCEEDED", "PENDING"] } } });
  for (const o of overdue) {
    await prisma.$transaction((tx) => cancelOrderTx(tx, o.id, { type: "SYSTEM" }, "Заказ не был оплачен до даты получения"));
    stats.ordersCancelled++;
  }
  return stats;
}

// ─────────────── Возвраты ───────────────

export async function createRefund(orderId: string, userId: string, amountKop: number, reason: string, cancelOrder: boolean) {
  if (!Number.isSafeInteger(amountKop) || amountKop <= 0) throw new AppError("BAD_AMOUNT", "Неверная сумма возврата");
  if (!reason.trim()) throw new AppError("NO_REASON", "Укажите причину возврата");
  const prep = await prisma.$transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    const pay = await tx.payment.findFirst({ where: { orderId, status: "SUCCEEDED" } });
    if (!pay || !pay.externalId) throw new AppError("NOT_PAID", "У заказа нет подтверждённой оплаты", 409);
    await lockPayment(tx, pay.id);
    const refunded = await tx.refund.aggregate({ where: { paymentId: pay.id, status: { in: ["PENDING", "SUCCEEDED"] } }, _sum: { amountKop: true } });
    const left = pay.amountKop - (refunded._sum.amountKop ?? 0);
    if (amountKop > left) throw new AppError("TOO_MUCH", `Можно вернуть не больше ${left / 100} ₽`, 409);
    const refund = await tx.refund.create({ data: { paymentId: pay.id, amountKop, reason: reason.trim(), idempotencyKey: randomToken(24), createdById: userId } });
    await setPaymentStatus(tx, orderId, "REFUND_PENDING", { type: "STAFF", userId }, reason);
    if (cancelOrder && !["CANCELLED", "DELIVERED", "PICKED_UP"].includes(o.fulfillmentStatus)) {
      await cancelOrderTx(tx, orderId, { type: "STAFF", userId }, "Отмена с возвратом: " + reason);
    }
    if (o.cancelRequestedAt) await tx.order.update({ where: { id: orderId }, data: { cancelRequestedAt: null } });
    await audit(tx, { actorUserId: userId, action: "refund.create", entityType: "Order", entityId: orderId, diff: { amountKop, reason, cancelOrder } });
    const items = await tx.orderItem.findMany({ where: { orderId } });
    return { refund, pay, phone: o.customerPhone, items, deliveryPriceKop: o.deliveryPriceKop };
  });
  const provider = getProvider(prep.pay.provider);
  const receiptItems =
    amountKop === prep.pay.amountKop ? buildReceiptItems(prep.items, prep.deliveryPriceKop) : [{ description: "Возврат по заказу", quantity: 1, amountKop }];
  try {
    const r = await provider.createRefund({ externalId: prep.pay.externalId!, amountKop, idempotencyKey: prep.refund.idempotencyKey, receipt: { customerPhone: prep.phone, items: receiptItems }, reason });
    await prisma.refund.update({ where: { id: prep.refund.id }, data: { externalRefundId: r.externalRefundId } });
    await applyRefundStatus(prep.refund.id, r.status);
  } catch (e) {
    console.error("createRefund failed", e);
    await applyRefundStatus(prep.refund.id, "canceled");
    throw new AppError("PROVIDER_ERROR", "Платёжный сервис не принял возврат. Попробуйте позже.", 502);
  }
  return prisma.refund.findUniqueOrThrow({ where: { id: prep.refund.id } });
}

export async function syncRefund(refundId: string) {
  const r = await prisma.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: true } });
  if (!r.externalRefundId || r.status !== "PENDING") return;
  const s = await getProvider(r.payment.provider).getRefund(r.externalRefundId);
  await applyRefundStatus(refundId, s.status);
}

/** Статус возврата меняется только по данным провайдера (тест 14). */
async function applyRefundStatus(refundId: string, status: "pending" | "succeeded" | "canceled") {
  if (status === "pending") return;
  await prisma.$transaction(async (tx) => {
    const r0 = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: true } });
    await lockOrder(tx, r0.payment.orderId);
    const r = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: true } });
    if (r.status !== "PENDING") return;
    await tx.refund.update({ where: { id: r.id }, data: { status: status === "succeeded" ? "SUCCEEDED" : "FAILED", completedAt: new Date() } });
    const agg = await tx.refund.groupBy({ by: ["status"], where: { paymentId: r.paymentId }, _sum: { amountKop: true } });
    const sum = (s: string) => agg.find((a) => a.status === s)?._sum.amountKop ?? 0;
    const done = sum("SUCCEEDED");
    const pending = sum("PENDING");
    const next = pending > 0 ? "REFUND_PENDING" : done === 0 ? "SUCCEEDED" : done >= r.payment.amountKop ? "REFUNDED" : "PARTIALLY_REFUNDED";
    await setPaymentStatus(tx, r.payment.orderId, next, { type: "PROVIDER" }, status === "succeeded" ? `Возврат ${r.amountKop / 100} ₽ подтверждён` : "Возврат отклонён провайдером");
    if (status === "succeeded") await notifyCustomer(tx, "REFUND", `Возврат ${r.amountKop / 100} ₽ оформлен`, r.payment.orderId);
    else await notifyStaff(tx, "ORDER_ISSUE", "Провайдер отклонил возврат", r.payment.orderId);
  });
}
