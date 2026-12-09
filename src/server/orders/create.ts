import "server-only";
import { AppError } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { dateOnly, shopDate } from "@/lib/time";
import type { CheckoutInput } from "@/lib/validation";
import { z } from "zod";
import { customRequestSchema } from "@/lib/validation";
import { prisma } from "../db";
import { getSettings } from "../settings";
import { quoteCart } from "../cart/quote";
import { bookSlot } from "../delivery/slots";
import { reserveStock } from "../inventory/ready";
import { notifyCustomer, notifyStaff } from "../notifications";
import { transitionOrder } from "./transition";
import { deriveAccessToken, formatOrderNumber, tokenHash, type ItemSnapshot } from "./common";
import { createPaymentForOrder } from "../payments/service";
import type { Prisma } from "@/generated/prisma/client";

export interface CreateOrderResult {
  orderId: string;
  orderNumber: string;
  accessToken: string;
  next: "PAY" | "WAIT_APPROVAL";
  paymentUrl: string | null;
  paymentError?: string;
}

function validateContacts(input: { customerPhone: string; deliveryMethod: string; deliveryAddress?: string | null; recipientPhone?: string | null; deliveryDate: string }) {
  const phone = normalizePhone(input.customerPhone);
  if (!phone) throw new AppError("BAD_PHONE", "Проверьте номер телефона — нужен российский номер, например +7 913 123-45-67");
  const recipientPhone = input.recipientPhone ? normalizePhone(input.recipientPhone) : null;
  if (input.recipientPhone && !recipientPhone) throw new AppError("BAD_PHONE", "Проверьте телефон получателя");
  if (input.deliveryMethod === "DELIVERY" && !input.deliveryAddress) throw new AppError("NO_ADDRESS", "Укажите адрес доставки");
  if (input.deliveryDate < shopDate()) throw new AppError("BAD_DATE", "Дата получения уже прошла");
  return { phone, recipientPhone };
}

async function existingResult(idempotencyKey: string): Promise<CreateOrderResult | null> {
  const o = await prisma.order.findUnique({ where: { idempotencyKey }, include: { payments: { where: { status: "PENDING" } } } });
  if (!o) return null;
  return {
    orderId: o.id,
    orderNumber: formatOrderNumber(o.number),
    accessToken: deriveAccessToken(idempotencyKey),
    next: o.kind === "READY_ONLY" ? "PAY" : "WAIT_APPROVAL",
    paymentUrl: o.payments[0]?.confirmationUrl ?? null,
  };
}

/** Оформление заказа из корзины (сценарии А и Б, ТЗ §9.1–9.2). Идемпотентно по ключу. */
export async function createOrder(input: CheckoutInput): Promise<CreateOrderResult> {
  const prev = await existingResult(input.idempotencyKey);
  if (prev) return prev;

  const { phone, recipientPhone } = validateContacts(input);
  const settings = await getSettings();
  const quote = await quoteCart({ ...input, customerPhone: phone }, { strict: true });
  if (quote.items.length === 0) throw new AppError("EMPTY_CART", "Корзина пуста");
  const token = deriveAccessToken(input.idempotencyKey);

  let orderId: string;
  let number: number;
  try {
    ({ orderId, number } = await prisma.$transaction(async (tx) => {
      const slot = await bookSlot(tx, input.slotId, input.deliveryDate, input.deliveryMethod, quote.prepMinutes);
      if (quote.promoCodeId) {
        const n = await tx.$executeRaw`UPDATE "PromoCode" SET "usesCount" = "usesCount" + 1
          WHERE id = ${quote.promoCodeId} AND "isActive" AND ("maxUses" IS NULL OR "usesCount" < "maxUses")`;
        if (n !== 1) throw new AppError("PROMO_INVALID", "Промокод уже использован максимальное число раз");
      }
      const order = await tx.order.create({
        data: {
          accessTokenHash: tokenHash(token),
          idempotencyKey: input.idempotencyKey,
          kind: quote.kind,
          customerName: input.customerName,
          customerPhone: phone,
          recipientName: input.recipientName,
          recipientPhone,
          deliveryMethod: input.deliveryMethod,
          deliveryAddress: input.deliveryMethod === "DELIVERY" ? input.deliveryAddress : null,
          deliveryDate: dateOnly(input.deliveryDate),
          deliverySlotId: slot.id,
          cardText: input.cardText,
          floristComment: input.floristComment,
          promoCodeId: quote.promoCodeId,
          itemsTotalKop: quote.itemsTotalKop,
          discountKop: quote.discountKop,
          deliveryPriceKop: quote.deliveryPriceKop,
          totalKop: quote.totalKop,
          isPriceFinal: quote.isPriceFinal,
          consentPdAt: new Date(),
          items: {
            create: quote.items.map((i) => ({
              productId: i.productId,
              productType: i.type,
              quantity: i.quantity,
              unitPriceKop: i.unitPriceKop,
              discountKop: i.discountKop,
              lineTotalKop: i.lineTotalKop,
              isPriceFinal: !i.needsApproval,
              snapshot: {
                name: i.name,
                slug: i.slug,
                imageKey: i.imageKey,
                breakdown: i.breakdown,
                selectedColors: i.selectedColors,
                selectedVariants: i.selectedVariants,
                tracksStock: i.tracksStock,
                isDemo: i.isDemo,
              } satisfies ItemSnapshot as unknown as Prisma.InputJsonValue,
            })),
          },
        },
      });
      if (quote.promoCodeId) {
        await tx.promoRedemption.create({ data: { promoCodeId: quote.promoCodeId, orderId: order.id, customerPhone: phone } });
      }
      const no = formatOrderNumber(order.number);
      if (quote.kind === "READY_ONLY") {
        const stock = quote.items.filter((i) => i.tracksStock).map((i) => ({ productId: i.productId, name: i.name, quantity: i.quantity }));
        await reserveStock(tx, order.id, stock, new Date(Date.now() + settings.reservationMinutes * 60000));
        await transitionOrder(tx, order.id, "AWAITING_PAYMENT", { type: "SYSTEM" }, { note: "Готовые товары зарезервированы" });
        await notifyCustomer(tx, "ORDER_CREATED", `Заказ ${no} создан — можно оплачивать`, order.id);
      } else {
        await transitionOrder(tx, order.id, "PENDING_APPROVAL", { type: "SYSTEM" });
        await notifyStaff(tx, "ORDER_CREATED", `Новый заказ ${no} ждёт подтверждения`, order.id);
        await notifyCustomer(tx, "ORDER_CREATED", `Заказ ${no} принят. Проверяем наличие цветов${quote.items.some((i) => i.tracksStock) ? " и готовых позиций" : ""}`, order.id);
      }
      return { orderId: order.id, number: order.number };
    }));
  } catch (e) {
    // Гонка двух одинаковых запросов: второй упирается в UNIQUE(idempotencyKey)
    if ((e as { code?: string }).code === "P2002") {
      const again = await existingResult(input.idempotencyKey);
      if (again) return again;
    }
    throw e;
  }

  const result: CreateOrderResult = {
    orderId,
    orderNumber: formatOrderNumber(number),
    accessToken: token,
    next: quote.kind === "READY_ONLY" ? "PAY" : "WAIT_APPROVAL",
    paymentUrl: null,
  };
  if (quote.kind === "READY_ONLY") {
    try {
      result.paymentUrl = await createPaymentForOrder(orderId);
    } catch (e) {
      result.paymentError = e instanceof AppError ? e.message : "Не удалось создать платёж — попробуйте оплатить со страницы заказа";
    }
  }
  return result;
}

/** Индивидуальная заявка (сценарий В, ТЗ §4.6, §9.3). Цена — после согласования. */
export async function createCustomRequest(input: z.infer<typeof customRequestSchema>, referenceImageKeys: string[] = []): Promise<CreateOrderResult> {
  const prev = await existingResult(input.idempotencyKey);
  if (prev) return prev;
  const { phone, recipientPhone } = validateContacts(input);
  const settings = await getSettings();
  const token = deriveAccessToken(input.idempotencyKey);
  const budgetKop = input.budgetRub * 100;
  const { orderId, number } = await prisma.$transaction(async (tx) => {
    const slot = await bookSlot(tx, input.slotId, input.deliveryDate, input.deliveryMethod, Math.max(settings.minPrepMinutes, 120));
    const order = await tx.order.create({
      data: {
        accessTokenHash: tokenHash(token),
        idempotencyKey: input.idempotencyKey,
        kind: "CUSTOM",
        customerName: input.customerName,
        customerPhone: phone,
        recipientName: input.recipientName,
        recipientPhone,
        deliveryMethod: input.deliveryMethod,
        deliveryAddress: input.deliveryMethod === "DELIVERY" ? input.deliveryAddress : null,
        deliveryDate: dateOnly(input.deliveryDate),
        deliverySlotId: slot.id,
        cardText: input.cardText,
        floristComment: input.comment || null,
        itemsTotalKop: 0,
        totalKop: 0,
        isPriceFinal: false,
        consentPdAt: new Date(),
        items: {
          create: [{
            productType: "CUSTOM",
            quantity: 1,
            unitPriceKop: 0,
            lineTotalKop: 0,
            isPriceFinal: false,
            snapshot: { name: "Индивидуальная композиция", composition: [input.preferredFlowers, input.preferredColors].filter(Boolean).join("; ") } as Prisma.InputJsonValue,
          }],
        },
        customRequest: {
          create: {
            budgetKop,
            preferredFlowers: input.preferredFlowers,
            preferredColors: input.preferredColors,
            occasion: input.occasion,
            sizeNotes: input.sizeNotes,
            addonsWanted: input.addonsWanted,
            comment: input.comment,
            referenceImageKeys,
          },
        },
      },
    });
    const no = formatOrderNumber(order.number);
    await transitionOrder(tx, order.id, "PENDING_APPROVAL", { type: "SYSTEM" });
    await notifyStaff(tx, "CUSTOM_REQUEST", `Индивидуальная заявка ${no}, бюджет ${input.budgetRub} ₽`, order.id);
    await notifyCustomer(tx, "ORDER_CREATED", `Заявка ${no} принята. Флорист предложит состав и цену`, order.id);
    return { orderId: order.id, number: order.number };
  });
  return { orderId, orderNumber: formatOrderNumber(number), accessToken: token, next: "WAIT_APPROVAL", paymentUrl: null };
}
