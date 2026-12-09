import "server-only";
import type { PaymentProvider } from "./provider";
import { TestPaymentProvider } from "./test-provider";
import { YooKassaProvider } from "./yookassa";

const providers: Record<string, () => PaymentProvider> = {
  test: () => new TestPaymentProvider(),
  yookassa: () => new YooKassaProvider(),
};

export function testPaymentsAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_TEST_PAYMENTS_IN_PROD === "true";
}

export function getProvider(id?: string): PaymentProvider {
  const key = id ?? process.env.PAYMENTS_PROVIDER ?? "test";
  if (key === "test" && !testPaymentsAllowed()) {
    throw new Error("Тестовые платежи запрещены в production (ALLOW_TEST_PAYMENTS_IN_PROD=false)");
  }
  const make = providers[key];
  if (!make) throw new Error(`Платёжный провайдер «${key}» не поддерживается`);
  return make();
}

export function getTestProvider() {
  if (!testPaymentsAllowed()) throw new Error("Тестовые платежи отключены");
  return new TestPaymentProvider();
}
