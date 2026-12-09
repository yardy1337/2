import "server-only";
import { hmac, randomToken, safeEqual } from "@/lib/tokens";
import { prisma } from "../db";
import type { PaymentProvider, ProviderPayment } from "./provider";

/**
 * ТЕСТОВЫЙ провайдер. Деньги не списываются. Страница /test-payment/:id явно
 * помечена как тестовая. В production отключён, если не разрешён флагом.
 */
export class TestPaymentProvider implements PaymentProvider {
  readonly id = "test";
  readonly isTest = true;

  private secret() {
    const s = process.env.TEST_PAYMENTS_SECRET;
    if (!s) throw new Error("TEST_PAYMENTS_SECRET не задан");
    return s;
  }

  async createPayment(i: Parameters<PaymentProvider["createPayment"]>[0]) {
    const p = await prisma.testProviderPayment.create({ data: { amountKop: i.amountKop, description: i.description } });
    return { externalId: p.id, confirmationUrl: `${process.env.APP_URL ?? ""}/test-payment/${p.id}` };
  }

  async getPayment(externalId: string): Promise<ProviderPayment> {
    const p = await prisma.testProviderPayment.findUniqueOrThrow({ where: { id: externalId } });
    return { externalId, status: p.status as ProviderPayment["status"], amountKop: p.amountKop, paidAt: p.status === "succeeded" ? p.updatedAt : undefined };
  }

  async cancelPayment(externalId: string) {
    const n = await prisma.testProviderPayment.updateMany({ where: { id: externalId, status: "pending" }, data: { status: "canceled" } });
    if (n.count === 1) return true;
    const p = await prisma.testProviderPayment.findUnique({ where: { id: externalId } });
    return p?.status === "canceled";
  }

  /** Используется тестовой страницей: имитирует действие покупателя у провайдера. */
  async simulate(externalId: string, outcome: "succeeded" | "canceled") {
    await prisma.testProviderPayment.updateMany({ where: { id: externalId, status: "pending" }, data: { status: outcome } });
    const body = JSON.stringify({ eventId: `payment.${outcome}:${externalId}`, type: "payment", externalId });
    return { body, signature: this.sign(body) };
  }

  sign(body: string) {
    return hmac(this.secret(), body);
  }

  async verifyWebhook(rawBody: string, headers: Headers) {
    const sig = headers.get("x-test-signature") ?? "";
    if (!safeEqual(sig, this.sign(rawBody))) return null;
    try {
      const b = JSON.parse(rawBody) as { eventId: string; externalId: string; type: "payment" | "refund" };
      if (typeof b.eventId !== "string" || typeof b.externalId !== "string") return null;
      return { eventId: b.eventId, externalId: b.externalId, kind: b.type === "refund" ? ("refund" as const) : ("payment" as const) };
    } catch {
      return null;
    }
  }

  async createRefund(i: { externalId: string; amountKop: number }) {
    const p = await prisma.testProviderPayment.findUniqueOrThrow({ where: { id: i.externalId } });
    if (p.status !== "succeeded" || p.refundedKop + i.amountKop > p.amountKop) {
      return { externalRefundId: `test-refund-${randomToken(8)}`, status: "canceled" as const };
    }
    await prisma.testProviderPayment.update({ where: { id: p.id }, data: { refundedKop: { increment: i.amountKop } } });
    return { externalRefundId: `test-refund-${randomToken(8)}`, status: "succeeded" as const };
  }

  async getRefund() {
    return { status: "succeeded" as const };
  }
}
