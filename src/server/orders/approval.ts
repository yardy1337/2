import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { allocate } from "@/lib/money";
import { prisma } from "../db";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { reserveStock } from "../inventory/ready";
import { notifyCustomer, notifyStaff } from "../notifications";
import { lockOrder, transitionOrder } from "./transition";
import { cancelOrderTx, formatOrderNumber, stockLinesForOrder, type ItemSnapshot } from "./common";
import type { FulfillmentStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { cancelLivePayment, syncOrderPayments } from "../payments/service";

/** Продавец подтверждает наличие, состав и цену → можно оплачивать (ТЗ §9.2 п.7). */
export async function confirmOrder(orderId: string, userId: string, opts: { readyAt?: Date | null; expectedVersion?: number } = {}) {
  const settings = await getSettings();
  return prisma.$transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (o.fulfillmentStatus !== "PENDING_APPROVAL") throw new AppError("BAD_STATE", "Подтвердить можно только заказ, ожидающий подтверждения", 409);
    if ((o.kind === "CUSTOM" && !o.isPriceFinal) || o.totalKop <= 0) {
      throw new AppError("PRICE_NOT_FINAL", "Цена не согласована: для индивидуального заказа отправьте покупателю предложение с составом и ценой", 409);
    }
    // Подтверждая, продавец фиксирует предварительную цену как окончательную
    await tx.order.update({ where: { id: orderId }, data: { isPriceFinal: true } });
    await tx.orderItem.updateMany({ where: { orderId }, data: { isPriceFinal: true } });
    // Готовые позиции резервируются только сейчас, перед выставлением оплаты (ТЗ §8.2)
    const stock = await stockLinesForOrder(tx, orderId);
    await reserveStock(tx, orderId, stock, new Date(Date.now() + settings.approvedPaymentHours * 3600000));
    const updated = await transitionOrder(tx, orderId, "AWAITING_PAYMENT", { type: "STAFF", userId }, {
      expectedVersion: opts.expectedVersion,
      note: "Наличие, состав и цена подтверждены",
      data: { readyAt: opts.readyAt ?? null },
    });
    await notifyCustomer(tx, "PAYMENT_AVAILABLE", `Заказ ${formatOrderNumber(o.number)} подтверждён — можно оплачивать`, orderId);
    await audit(tx, { actorUserId: userId, action: "order.confirm", entityType: "Order", entityId: orderId });
    return updated;
  });
}

export const proposalItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  composition: z.string().trim().max(500).default(""),
  quantity: z.number().int().min(1).max(50),
  unitPriceKop: z.number().int().min(0).max(100_000_000),
  productId: z.string().nullable().optional(),
  productType: z.enum(["READY", "STANDARD", "CUSTOM", "ADDON"]).default("CUSTOM"),
  tracksStock: z.boolean().default(false),
});

export const proposalSchema = z.object({
  items: z.array(proposalItemSchema).min(1).max(30),
  discountKop: z.number().int().min(0),
  deliveryPriceKop: z.number().int().min(0),
  readyAt: z.date().nullable().optional(),
  message: z.string().trim().max(1000).default(""),
});
export type ProposalInput = z.infer<typeof proposalSchema>;

export function proposalTotal(p: ProposalInput) {
  const items = p.items.reduce((s, i) => s + i.unitPriceKop * i.quantity, 0);
  if (p.discountKop > items) throw new AppError("BAD_DISCOUNT", "Скидка больше стоимости товаров");
  return { itemsTotalKop: items, totalKop: items - p.discountKop + p.deliveryPriceKop };
}

/** Предложение изменений: новый состав и ОКОНЧАТЕЛЬНАЯ цена (ТЗ §7.3). */
export async function proposeChanges(orderId: string, userId: string, input: ProposalInput) {
  const p = proposalSchema.parse(input);
  const { totalKop } = proposalTotal(p);
  if (totalKop <= 0) throw new AppError("BAD_TOTAL", "Итоговая цена должна быть больше нуля");
  return prisma.$transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (!["PENDING_APPROVAL", "CHANGES_PROPOSED"].includes(o.fulfillmentStatus)) {
      throw new AppError("BAD_STATE", "Предложить изменения можно только до оплаты", 409);
    }
    await tx.changeProposal.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "SUPERSEDED" } });
    await tx.changeProposal.create({
      data: { orderId, createdById: userId, proposedItems: { items: p.items, discountKop: p.discountKop, deliveryPriceKop: p.deliveryPriceKop } as Prisma.InputJsonValue, proposedTotalKop: totalKop, proposedReadyAt: p.readyAt ?? null, message: p.message },
    });
    await transitionOrder(tx, orderId, "CHANGES_PROPOSED", { type: "STAFF", userId }, { note: p.message || "Предложены изменения" });
    await notifyCustomer(tx, "CHANGES_PROPOSED", `Магазин предлагает изменения к заказу ${formatOrderNumber(o.number)} — нужен ваш ответ`, orderId);
    await audit(tx, { actorUserId: userId, action: "order.propose", entityType: "Order", entityId: orderId, diff: { totalKop } });
  });
}

/** Покупатель соглашается: состав и цена заменяются, готовые позиции резервируются, можно платить. */
export async function acceptProposal(orderId: string, proposalId: string) {
  const settings = await getSettings();
  try {
    return await prisma.$transaction(async (tx) => {
      const o = await lockOrder(tx, orderId);
      const prop = await tx.changeProposal.findFirst({ where: { id: proposalId, orderId } });
      if (!prop || prop.status !== "PENDING" || o.fulfillmentStatus !== "CHANGES_PROPOSED") {
        throw new AppError("BAD_STATE", "Это предложение уже неактуально — обновите страницу", 409);
      }
      const data = prop.proposedItems as unknown as ProposalInput;
      const { itemsTotalKop, totalKop } = proposalTotal(data);
      const lineTotals = data.items.map((i) => i.unitPriceKop * i.quantity);
      const discounts = allocate(data.discountKop, lineTotals);
      await tx.orderItem.deleteMany({ where: { orderId } });
      await tx.orderItem.createMany({
        data: data.items.map((i, idx) => ({
          orderId,
          productId: i.productId ?? null,
          productType: i.productType,
          quantity: i.quantity,
          unitPriceKop: i.unitPriceKop,
          discountKop: discounts[idx],
          lineTotalKop: lineTotals[idx] - discounts[idx],
          isPriceFinal: true,
          snapshot: { name: i.name, composition: i.composition, tracksStock: i.tracksStock && !!i.productId } satisfies ItemSnapshot as unknown as Prisma.InputJsonValue,
        })),
      });
      await tx.order.update({
        where: { id: orderId },
        data: { itemsTotalKop, discountKop: data.discountKop, deliveryPriceKop: data.deliveryPriceKop, totalKop, isPriceFinal: true, readyAt: prop.proposedReadyAt },
      });
      await tx.changeProposal.update({ where: { id: prop.id }, data: { status: "ACCEPTED", respondedAt: new Date() } });
      const stock = await stockLinesForOrder(tx, orderId);
      await reserveStock(tx, orderId, stock, new Date(Date.now() + settings.approvedPaymentHours * 3600000));
      await transitionOrder(tx, orderId, "AWAITING_PAYMENT", { type: "CUSTOMER" }, { note: "Покупатель согласился с изменениями" });
      await notifyStaff(tx, "PROPOSAL_ANSWERED", `Заказ ${formatOrderNumber(o.number)}: покупатель согласился с изменениями`, orderId);
    });
  } catch (e) {
    if (e instanceof AppError && e.code === "OUT_OF_STOCK") {
      await notifyStaff(prisma, "ORDER_ISSUE", `Покупатель согласился с изменениями, но часть готовых позиций уже продана`, orderId);
      throw new AppError("OUT_OF_STOCK", "Часть готовых букетов уже продана. Магазин свяжется с вами и предложит замену.", 409);
    }
    throw e;
  }
}

export async function declineProposal(orderId: string, proposalId: string, comment = "") {
  return prisma.$transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    const prop = await tx.changeProposal.findFirst({ where: { id: proposalId, orderId, status: "PENDING" } });
    if (!prop || o.fulfillmentStatus !== "CHANGES_PROPOSED") throw new AppError("BAD_STATE", "Это предложение уже неактуально", 409);
    await tx.changeProposal.update({ where: { id: prop.id }, data: { status: "DECLINED", respondedAt: new Date() } });
    await transitionOrder(tx, orderId, "PENDING_APPROVAL", { type: "CUSTOMER" }, { note: "Покупатель не согласен с изменениями" + (comment ? `: ${comment}` : "") });
    await notifyStaff(tx, "PROPOSAL_ANSWERED", `Заказ ${formatOrderNumber(o.number)}: покупатель НЕ согласен с изменениями${comment ? ` — «${comment}»` : ""}`, orderId);
  });
}

/** Отклонить заказ с причиной (до оплаты). */
export async function rejectOrder(orderId: string, userId: string, reason: string) {
  if (!reason.trim()) throw new AppError("NO_REASON", "Укажите причину отказа");
  await cancelLivePayment(orderId);
  return prisma.$transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (["CONFIRMED", "ASSEMBLING", "READY", "OUT_FOR_DELIVERY"].includes(o.fulfillmentStatus) || o.paymentStatus === "SUCCEEDED") {
      throw new AppError("PAID", "Заказ оплачен — оформите возврат", 409);
    }
    await cancelOrderTx(tx, orderId, { type: "STAFF", userId }, reason.trim());
    await audit(tx, { actorUserId: userId, action: "order.reject", entityType: "Order", entityId: orderId, diff: { reason } });
  });
}

const CUSTOMER_NOTIFY: Partial<Record<FulfillmentStatus, [Parameters<typeof notifyCustomer>[1], string]>> = {
  ASSEMBLING: ["ORDER_CONFIRMED", "Собираем ваш букет"],
  READY: ["ORDER_READY", "Букет готов"],
  OUT_FOR_DELIVERY: ["OUT_FOR_DELIVERY", "Передали курьеру"],
  DELIVERED: ["ORDER_COMPLETED", "Заказ доставлен. Спасибо!"],
  PICKED_UP: ["ORDER_COMPLETED", "Заказ получен. Спасибо!"],
};

/** Смена рабочего статуса продавцом (сборка, готов, доставка, проблема, возврат из «проблемы»). */
export async function staffSetStatus(orderId: string, userId: string, to: FulfillmentStatus, note?: string, expectedVersion?: number) {
  if (to === "CANCELLED" || to === "AWAITING_PAYMENT" || to === "CONFIRMED") {
    throw new AppError("BAD_TRANSITION", "Для этого действия используйте отдельную кнопку", 409);
  }
  return prisma.$transaction(async (tx) => {
    const o = await transitionOrder(tx, orderId, to, { type: "STAFF", userId }, { note, expectedVersion });
    const n = CUSTOMER_NOTIFY[to];
    if (n) await notifyCustomer(tx, n[0], n[1], orderId);
    if (to === "ISSUE") await notifyStaff(tx, "ORDER_ISSUE", `Заказ ${formatOrderNumber(o.number)} помечен как проблемный`, orderId);
    await audit(tx, { actorUserId: userId, action: "order.status", entityType: "Order", entityId: orderId, diff: { to, note } });
    return o;
  });
}

/** Покупатель: отмена неоплаченного заказа или запрос отмены/возврата оплаченного (ТЗ §9.5). */
export async function customerCancel(orderId: string, reason: string) {
  await syncOrderPayments(orderId);
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  const paid = ["SUCCEEDED", "REFUND_PENDING", "PARTIALLY_REFUNDED"].includes(o.paymentStatus);
  if (["DELIVERED", "PICKED_UP", "CANCELLED"].includes(o.fulfillmentStatus)) throw new AppError("FINAL", "Заказ уже завершён");
  if (!paid) {
    const canceled = await cancelLivePayment(orderId);
    if (!canceled) throw new AppError("PAYMENT_IN_PROGRESS", "Платёж сейчас обрабатывается. Попробуйте через несколько минут или свяжитесь с магазином.", 409);
    await prisma.$transaction(async (tx) => {
      await cancelOrderTx(tx, orderId, { type: "CUSTOMER" }, reason || "Отменено покупателем");
      await notifyStaff(tx, "CANCEL_REQUESTED", `Покупатель отменил неоплаченный заказ ${formatOrderNumber(o.number)}`, orderId);
    });
    return { cancelled: true };
  }
  if (o.cancelRequestedAt) return { cancelled: false, requested: true };
  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { cancelRequestedAt: new Date(), cancelReason: reason || null } });
    await tx.orderStatusHistory.create({ data: { orderId, field: "FULFILLMENT", fromStatus: o.fulfillmentStatus, toStatus: o.fulfillmentStatus, actorType: "CUSTOMER", note: "Запрос на отмену: " + (reason || "без причины") } });
    await notifyStaff(tx, "CANCEL_REQUESTED", `Запрос на отмену оплаченного заказа ${formatOrderNumber(o.number)}`, orderId);
  });
  return { cancelled: false, requested: true };
}
