import type { Kop } from "@/lib/money";

export type ProviderPaymentStatus = "pending" | "succeeded" | "canceled";

export interface ProviderPayment {
  externalId: string;
  status: ProviderPaymentStatus;
  amountKop: Kop;
  metadataOrderId?: string;
  paidAt?: Date;
}

export interface ReceiptItem {
  description: string;
  quantity: number;
  amountKop: Kop; // цена за единицу с учётом скидки
}

export interface Receipt {
  customerPhone: string;
  items: ReceiptItem[];
}

export interface PaymentProvider {
  readonly id: string;
  readonly isTest: boolean;
  createPayment(i: {
    paymentId: string;
    orderId: string;
    amountKop: Kop;
    description: string;
    idempotencyKey: string;
    returnUrl: string;
    receipt: Receipt;
  }): Promise<{ externalId: string; confirmationUrl: string }>;
  getPayment(externalId: string): Promise<ProviderPayment>;
  /** Отменить незавершённый платёж. false — провайдер не позволяет (ждём его финального статуса). */
  cancelPayment(externalId: string): Promise<boolean>;
  /** Проверка подлинности уведомления. null — уведомление отклонено. */
  verifyWebhook(rawBody: string, headers: Headers, ip: string | null): Promise<{ eventId: string; externalId: string; kind: "payment" | "refund" } | null>;
  createRefund(i: { externalId: string; amountKop: Kop; idempotencyKey: string; receipt: Receipt; reason: string }): Promise<{ externalRefundId: string; status: ProviderPaymentStatus }>;
  getRefund(externalRefundId: string): Promise<{ status: ProviderPaymentStatus }>;
}
