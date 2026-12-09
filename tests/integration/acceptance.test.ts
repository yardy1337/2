/**
 * Критерии приёмки ТЗ §21 — на реальной PostgreSQL (DATABASE_URL_TEST).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { resetDb, seedFixtures, checkout, type Fx } from "./fixtures";
import { createOrder } from "@/server/orders/create";
import { acceptProposal, confirmOrder, proposeChanges, staffSetStatus, customerCancel, rejectOrder } from "@/server/orders/approval";
import { createPaymentForOrder, createRefund, expireStale, handleWebhook } from "@/server/payments/service";
import { TestPaymentProvider } from "@/server/payments/test-provider";
import { quoteCart } from "@/server/cart/quote";
import { findOrderIdByToken } from "@/server/orders/access";
import { sellOffline } from "@/server/inventory/ready";

const provider = new TestPaymentProvider();

async function payOrder(orderId: string, outcome: "succeeded" | "canceled" = "succeeded") {
  const pay = await prisma.payment.findFirstOrThrow({ where: { orderId, status: "PENDING" } });
  const { body, signature } = await provider.simulate(pay.externalId!, outcome);
  return handleWebhook("test", body, new Headers({ "x-test-signature": signature }), "127.0.0.1");
}

const order = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });
const inv = (productId: string) => prisma.readyInventory.findUniqueOrThrow({ where: { productId } });

let fx: Fx;
beforeEach(async () => {
  await resetDb();
  fx = await seedFixtures();
});

describe("Тест 1. Готовый букет", () => {
  it("оплата → товар больше нельзя купить", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    expect(r.next).toBe("PAY");
    expect(r.paymentUrl).toContain("/test-payment/");
    expect((await order(r.orderId)).fulfillmentStatus).toBe("AWAITING_PAYMENT");
    expect(await payOrder(r.orderId)).toMatchObject({ result: "succeeded" });
    const o = await order(r.orderId);
    expect(o.paymentStatus).toBe("SUCCEEDED");
    expect(o.fulfillmentStatus).toBe("READY");
    expect(await inv(fx.ready.id)).toMatchObject({ quantityAvailable: 0, quantityReserved: 0 });
    await expect(createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]))).rejects.toThrow(/нет в наличии/);
  });
});

describe("Тест 2. Одновременная покупка последнего экземпляра", () => {
  it("зарезервировать может только один", async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }], { customerPhone: `+7913000001${i}` }))),
    );
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(await inv(fx.ready.id)).toMatchObject({ quantityAvailable: 1, quantityReserved: 1 });
    expect(await prisma.order.count()).toBe(1);
  });
});

describe("Тест 3. Типовой букет", () => {
  it("заявка без списания денег, оплата только после подтверждения", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }]));
    expect(r.next).toBe("WAIT_APPROVAL");
    expect(r.paymentUrl).toBeNull();
    const o = await order(r.orderId);
    expect(o).toMatchObject({ fulfillmentStatus: "PENDING_APPROVAL", paymentStatus: "NOT_REQUIRED_YET", totalKop: 265000 });
    expect(await prisma.payment.count()).toBe(0);
    await expect(createPaymentForOrder(r.orderId)).rejects.toThrow(/нельзя оплатить/);
    await confirmOrder(r.orderId, fx.seller.id);
    expect((await order(r.orderId)).fulfillmentStatus).toBe("AWAITING_PAYMENT");
    await createPaymentForOrder(r.orderId);
    await payOrder(r.orderId);
    expect(await order(r.orderId)).toMatchObject({ fulfillmentStatus: "CONFIRMED", paymentStatus: "SUCCEEDED" });
    await staffSetStatus(r.orderId, fx.seller.id, "ASSEMBLING");
  });
});

describe("Тест 4. Отсутствие цветка", () => {
  it("без белых хризантем рецепт недоступен и не оформляется", async () => {
    await prisma.flowerVariant.update({ where: { id: fx.chrWhite.id }, data: { isAvailable: false } });
    const q = await quoteCart({ items: [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }], deliveryMethod: "PICKUP" });
    expect(q.errors[0]).toMatch(/Хризантема/);
    await expect(createOrder(checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }]))).rejects.toThrow(/нет «Хризантема»/);
  });
  it("нельзя выбрать отсутствующий цвет", async () => {
    await prisma.flowerVariant.update({ where: { id: fx.roseWhite.id }, data: { isAvailable: false } });
    const ing = await prisma.recipeIngredient.findFirstOrThrow({ where: { productId: fx.nezhnost.id, flowerTypeId: fx.rose.id } });
    await expect(createOrder(checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: { [ing.id]: fx.roseWhite.id } }]))).rejects.toThrow(/нет в наличии/);
  });
});

describe("Тест 5. Изменение состава", () => {
  it("без согласия покупателя нельзя ни оплатить, ни собирать", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }]));
    await proposeChanges(r.orderId, fx.seller.id, {
      items: [{ name: "Нежность (розы белые вместо красных)", composition: "Роза белая × 5, хризантема × 4", quantity: 1, unitPriceKop: 255000, productType: "STANDARD", tracksStock: false }],
      discountKop: 0, deliveryPriceKop: 0, message: "Красных роз не хватает", readyAt: null,
    });
    expect((await order(r.orderId)).fulfillmentStatus).toBe("CHANGES_PROPOSED");
    await expect(createPaymentForOrder(r.orderId)).rejects.toThrow();
    await expect(staffSetStatus(r.orderId, fx.seller.id, "ASSEMBLING")).rejects.toThrow();
    const prop = await prisma.changeProposal.findFirstOrThrow({ where: { orderId: r.orderId } });
    await acceptProposal(r.orderId, prop.id);
    const o = await order(r.orderId);
    expect(o).toMatchObject({ fulfillmentStatus: "AWAITING_PAYMENT", totalKop: 255000 });
    const items = await prisma.orderItem.findMany({ where: { orderId: r.orderId } });
    expect(items[0].unitPriceKop).toBe(255000);
  });
});

describe("Тест 6. Изменение цены", () => {
  it("новые расчёты — по новой цене, оформленный заказ — по старой", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }]));
    await prisma.flowerVariant.update({ where: { id: fx.roseRed.id }, data: { retailPriceKop: 35000 } });
    const q = await quoteCart({ items: [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }], deliveryMethod: "PICKUP" });
    expect(q.totalKop).toBe(265000 + 5 * 5000);
    expect((await order(r.orderId)).totalKop).toBe(265000);
    await confirmOrder(r.orderId, fx.seller.id);
    expect((await order(r.orderId)).totalKop).toBe(265000);
  });
});

describe("Тест 7. Дополнительный подарок", () => {
  it("премиум-букет + мишка со скидкой", async () => {
    const q0 = await quoteCart({ items: [{ productId: fx.premium.id, quantity: 1, selection: {} }], deliveryMethod: "PICKUP" });
    expect(q0.suggestions[0]?.targetProductId).toBe(fx.bear.id);
    const q = await quoteCart({ items: [{ productId: fx.premium.id, quantity: 1, selection: {} }, { productId: fx.bear.id, quantity: 1, selection: {} }], deliveryMethod: "DELIVERY" });
    const premiumPrice = 15 * 30000 + 50000;
    expect(q.discountKop).toBe(36000);
    expect(q.totalKop).toBe(premiumPrice + 120000 - 36000 + 25000);
  });
});

describe("Тест 8. Смешанная корзина", () => {
  it("сначала подтверждение, потом один платёж", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }, { productId: fx.nezhnost.id, quantity: 1, selection: {} }]));
    expect(r.next).toBe("WAIT_APPROVAL");
    expect(await inv(fx.ready.id)).toMatchObject({ quantityReserved: 0 });
    await confirmOrder(r.orderId, fx.seller.id);
    expect(await inv(fx.ready.id)).toMatchObject({ quantityReserved: 1 });
    const url1 = await createPaymentForOrder(r.orderId);
    const url2 = await createPaymentForOrder(r.orderId);
    expect(url1).toBe(url2);
    expect(await prisma.payment.count({ where: { orderId: r.orderId } })).toBe(1);
    await payOrder(r.orderId);
    expect(await order(r.orderId)).toMatchObject({ fulfillmentStatus: "CONFIRMED", paymentStatus: "SUCCEEDED", totalKop: 300000 + 265000 });
    expect(await inv(fx.ready.id)).toMatchObject({ quantityAvailable: 0, quantityReserved: 0 });
  });
});

describe("Тест 9. Ошибка оплаты", () => {
  it("заказ не становится оплаченным, резерв снимается", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    await payOrder(r.orderId, "canceled");
    expect(await order(r.orderId)).toMatchObject({ paymentStatus: "FAILED", fulfillmentStatus: "AWAITING_PAYMENT" });
    expect(await inv(fx.ready.id)).toMatchObject({ quantityAvailable: 1, quantityReserved: 0 });
    // повторная попытка оплаты заново резервирует
    await createPaymentForOrder(r.orderId);
    expect(await inv(fx.ready.id)).toMatchObject({ quantityReserved: 1 });
  });
  it("истёкший резерв снимается только после проверки статуса у провайдера", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    const future = new Date(Date.now() + 16 * 60000);
    await expireStale(future);
    expect(await inv(fx.ready.id)).toMatchObject({ quantityReserved: 0 });
    const pay = await prisma.payment.findFirstOrThrow({ where: { orderId: r.orderId } });
    expect(pay.status).toBe("EXPIRED");
    expect((await prisma.testProviderPayment.findUniqueOrThrow({ where: { id: pay.externalId! } })).status).toBe("canceled");
  });
  it("возврат на страницу магазина без подтверждения провайдера ничего не меняет", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    const { syncOrderPayments } = await import("@/server/payments/service");
    await syncOrderPayments(r.orderId);
    expect((await order(r.orderId)).paymentStatus).toBe("PENDING");
  });
});

describe("Тест 10. Повторный webhook", () => {
  it("заказ не оплачивается повторно", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    const pay = await prisma.payment.findFirstOrThrow({ where: { orderId: r.orderId } });
    const { body, signature } = await provider.simulate(pay.externalId!, "succeeded");
    const results = await Promise.all(Array.from({ length: 5 }, () => handleWebhook("test", body, new Headers({ "x-test-signature": signature }), null)));
    expect(results.filter((x) => x.result === "succeeded")).toHaveLength(1);
    expect(await prisma.paymentEvent.count()).toBe(1);
    expect(await prisma.orderStatusHistory.count({ where: { orderId: r.orderId, toStatus: "READY" } })).toBe(1);
    expect(await inv(fx.ready.id)).toMatchObject({ quantityAvailable: 0 });
  });
  it("поддельный webhook отклоняется", async () => {
    const r = await handleWebhook("test", JSON.stringify({ eventId: "x", externalId: "y", type: "payment" }), new Headers({ "x-test-signature": "bad" }), null);
    expect(r.status).toBe(400);
  });
});

describe("Тест 11. Доставка", () => {
  it("заполненный интервал выбрать нельзя; администратор меняет лимит", async () => {
    await prisma.deliverySlot.update({ where: { id: fx.slot.id }, data: { capacity: 1 } });
    await createOrder(checkout(fx, [{ productId: fx.bear.id, quantity: 1, selection: {} }]));
    await expect(createOrder(checkout(fx, [{ productId: fx.bear.id, quantity: 1, selection: {} }]))).rejects.toThrow(/занят/);
    await prisma.deliverySlot.update({ where: { id: fx.slot.id }, data: { capacity: 2 } });
    await createOrder(checkout(fx, [{ productId: fx.bear.id, quantity: 1, selection: {} }]));
  });
  it("отмена освобождает место", async () => {
    await prisma.deliverySlot.update({ where: { id: fx.slot.id }, data: { capacity: 1 } });
    const r = await createOrder(checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }]));
    await rejectOrder(r.orderId, fx.seller.id, "Нет нужного количества роз");
    expect((await prisma.deliverySlot.findUniqueOrThrow({ where: { id: fx.slot.id } })).bookedCount).toBe(0);
  });
});

describe("Тест 13. Доступ к чужому заказу", () => {
  it("по номеру и подбору заказ не открывается", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }]));
    expect(await findOrderIdByToken(r.accessToken)).toBe(r.orderId);
    expect(await findOrderIdByToken("1")).toBeNull();
    expect(await findOrderIdByToken(r.orderId)).toBeNull();
    expect(await findOrderIdByToken(r.accessToken.replace(/.$/, (c) => (c === "a" ? "b" : "a")))).toBeNull();
    const stored = await order(r.orderId);
    expect(stored.accessTokenHash).not.toBe(r.accessToken);
  });
  it("повтор оформления с тем же ключом не создаёт дубль", async () => {
    const input = checkout(fx, [{ productId: fx.nezhnost.id, quantity: 1, selection: {} }]);
    const [a, b] = await Promise.all([createOrder(input), createOrder(input)]);
    expect(a.orderId).toBe(b.orderId);
    expect(a.accessToken).toBe(b.accessToken);
    expect(await prisma.order.count()).toBe(1);
  });
});

describe("Тест 14. Возврат", () => {
  it("частичный и полный возврат по данным провайдера", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    await payOrder(r.orderId);
    await expect(createRefund(r.orderId, fx.admin.id, 400000, "Слишком много", false)).rejects.toThrow(/не больше/);
    await createRefund(r.orderId, fx.admin.id, 100000, "Помята упаковка", false);
    expect((await order(r.orderId)).paymentStatus).toBe("PARTIALLY_REFUNDED");
    await createRefund(r.orderId, fx.admin.id, 200000, "Отказ покупателя", true);
    expect(await order(r.orderId)).toMatchObject({ paymentStatus: "REFUNDED", fulfillmentStatus: "CANCELLED" });
    expect((await prisma.testProviderPayment.findFirstOrThrow()).refundedKop).toBe(300000);
  });
});

describe("Отмена и продажа в магазине", () => {
  it("покупатель отменяет неоплаченный заказ, резерв и слот освобождаются", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    await customerCancel(r.orderId, "Передумал");
    expect((await order(r.orderId)).fulfillmentStatus).toBe("CANCELLED");
    expect(await inv(fx.ready.id)).toMatchObject({ quantityReserved: 0, quantityAvailable: 1 });
  });
  it("оплаченный заказ — только запрос на отмену", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    await payOrder(r.orderId);
    const res = await customerCancel(r.orderId, "Передумал");
    expect(res.requested).toBe(true);
    const o = await order(r.orderId);
    expect(o.fulfillmentStatus).toBe("READY");
    expect(o.cancelRequestedAt).not.toBeNull();
  });
  it("«Продан» в магазине: товар сразу недоступен онлайн; поздняя оплата → проблема", async () => {
    const r = await createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]));
    await expireStale(new Date(Date.now() + 16 * 60000)); // резерв истёк
    expect(await prisma.$transaction((tx) => sellOffline(tx, fx.ready.id))).toBe(true);
    await expect(createOrder(checkout(fx, [{ productId: fx.ready.id, quantity: 1, selection: {} }]))).rejects.toThrow();
    // Покупатель всё же оплатил (поздний платёж у провайдера) — заказ на ручное урегулирование
    const pay = await prisma.payment.findFirstOrThrow({ where: { orderId: r.orderId } });
    await prisma.testProviderPayment.update({ where: { id: pay.externalId! }, data: { status: "pending" } });
    await prisma.payment.update({ where: { id: pay.id }, data: { status: "PENDING" } });
    await payOrder(r.orderId);
    expect(await order(r.orderId)).toMatchObject({ fulfillmentStatus: "ISSUE", paymentStatus: "SUCCEEDED" });
  });
});

describe("Целостность сумм", () => {
  it("промокод не делает сумму отрицательной и учитывается в БД", async () => {
    await prisma.promoCode.create({ data: { code: "BIG", discountType: "AMOUNT", discountValue: 10_000_000, maxUses: 1 } });
    const r = await createOrder(checkout(fx, [{ productId: fx.bear.id, quantity: 1, selection: {} }], { promoCode: "big", deliveryMethod: "DELIVERY", deliveryAddress: "ул. Лесная, 1" }));
    const o = await order(r.orderId);
    expect(o).toMatchObject({ itemsTotalKop: 120000, discountKop: 120000, deliveryPriceKop: 25000, totalKop: 25000 });
    await expect(createOrder(checkout(fx, [{ productId: fx.bear.id, quantity: 1, selection: {} }], { promoCode: "BIG" }))).rejects.toThrow(/максимальное/);
  });
});
