import "server-only";
import { kopToDecimalString, rubToKop } from "@/lib/money";
import type { PaymentProvider, ProviderPayment, Receipt } from "./provider";

/**
 * Адаптер ЮKassa (API v3). Используется только при PAYMENTS_PROVIDER=yookassa
 * и заполненных YOOKASSA_SHOP_ID / YOOKASSA_SECRET_KEY.
 * ВНИМАНИЕ: не проверен на реальном магазине — перед запуском прогнать в тестовом магазине ЮKassa.
 */
const API = "https://api.yookassa.ru/v3";

// Диапазоны адресов, с которых ЮKassa шлёт уведомления (документация ЮKassa).
const IPV4_RANGES = ["185.71.76.0/27", "185.71.77.0/27", "77.75.153.0/25", "77.75.156.11/32", "77.75.156.35/32", "77.75.154.128/25"];

function ipv4InCidr(ip: string, cidr: string) {
  const [range, bitsS] = cidr.split("/");
  const bits = Number(bitsS);
  const toInt = (s: string) => s.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (toInt(ip) & mask) === (toInt(range) & mask);
}

export function isYooKassaIp(ip: string | null) {
  if (!ip) return false;
  const v4 = ip.replace(/^::ffff:/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return IPV4_RANGES.some((c) => ipv4InCidr(v4, c));
  return ip.toLowerCase().startsWith("2a02:5180:");
}

type YkStatus = "pending" | "waiting_for_capture" | "succeeded" | "canceled";

function mapStatus(s: YkStatus): ProviderPayment["status"] {
  return s === "succeeded" ? "succeeded" : s === "canceled" ? "canceled" : "pending";
}

export class YooKassaProvider implements PaymentProvider {
  readonly id = "yookassa";
  readonly isTest = false;

  private auth() {
    const shop = process.env.YOOKASSA_SHOP_ID;
    const key = process.env.YOOKASSA_SECRET_KEY;
    if (!shop || !key) throw new Error("ЮKassa не настроена: заполните YOOKASSA_SHOP_ID и YOOKASSA_SECRET_KEY");
    return "Basic " + Buffer.from(`${shop}:${key}`).toString("base64");
  }

  private async call<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const res = await fetch(API + path, {
      method,
      headers: {
        Authorization: this.auth(),
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotence-Key": idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`ЮKassa ${method} ${path}: HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  private receipt(r: Receipt) {
    const tax = process.env.RECEIPT_TAX_SYSTEM_CODE;
    const vat = Number(process.env.RECEIPT_VAT_CODE || "1");
    return {
      customer: { phone: r.customerPhone.replace(/^\+/, "") },
      ...(tax ? { tax_system_code: Number(tax) } : {}),
      items: r.items.map((i) => ({
        description: i.description.slice(0, 128),
        quantity: String(i.quantity),
        amount: { value: kopToDecimalString(i.amountKop), currency: "RUB" },
        vat_code: vat,
        payment_mode: "full_payment",
        payment_subject: "commodity",
      })),
    };
  }

  private money(kop: number) {
    return { value: kopToDecimalString(kop), currency: "RUB" };
  }

  async createPayment(i: Parameters<PaymentProvider["createPayment"]>[0]) {
    const r = await this.call<{ id: string; confirmation: { confirmation_url: string } }>(
      "POST",
      "/payments",
      {
        amount: this.money(i.amountKop),
        capture: true,
        confirmation: { type: "redirect", return_url: i.returnUrl },
        description: i.description.slice(0, 128),
        metadata: { orderId: i.orderId, paymentId: i.paymentId },
        receipt: this.receipt(i.receipt),
      },
      i.idempotencyKey,
    );
    return { externalId: r.id, confirmationUrl: r.confirmation.confirmation_url };
  }

  async getPayment(externalId: string): Promise<ProviderPayment> {
    const r = await this.call<{ id: string; status: YkStatus; amount: { value: string }; metadata?: { orderId?: string }; captured_at?: string }>("GET", `/payments/${encodeURIComponent(externalId)}`);
    return {
      externalId: r.id,
      status: mapStatus(r.status),
      amountKop: rubToKop(r.amount.value),
      metadataOrderId: r.metadata?.orderId,
      paidAt: r.captured_at ? new Date(r.captured_at) : undefined,
    };
  }

  async cancelPayment(externalId: string) {
    // Платёж с capture=true в статусе pending отменить нельзя — дожидаемся финального статуса от ЮKassa.
    const p = await this.getPayment(externalId);
    return p.status === "canceled";
  }

  async verifyWebhook(rawBody: string, _headers: Headers, ip: string | null) {
    if (process.env.YOOKASSA_SKIP_IP_CHECK !== "true" && !isYooKassaIp(ip)) return null;
    try {
      const b = JSON.parse(rawBody) as { event: string; object: { id: string; payment_id?: string } };
      const kind = b.event.startsWith("refund.") ? ("refund" as const) : ("payment" as const);
      const externalId = kind === "refund" ? b.object.payment_id ?? "" : b.object.id;
      if (!externalId) return null;
      // Подлинность дополнительно обеспечивается повторным запросом статуса через API.
      return { eventId: `${b.event}:${b.object.id}`, externalId, kind };
    } catch {
      return null;
    }
  }

  async createRefund(i: { externalId: string; amountKop: number; idempotencyKey: string; receipt: Receipt; reason: string }) {
    const r = await this.call<{ id: string; status: "pending" | "succeeded" | "canceled" }>(
      "POST",
      "/refunds",
      { payment_id: i.externalId, amount: this.money(i.amountKop), description: i.reason.slice(0, 250), receipt: this.receipt(i.receipt) },
      i.idempotencyKey,
    );
    return { externalRefundId: r.id, status: r.status };
  }

  async getRefund(id: string) {
    const r = await this.call<{ status: "pending" | "succeeded" | "canceled" }>("GET", `/refunds/${encodeURIComponent(id)}`);
    return { status: r.status };
  }
}
