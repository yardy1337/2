import "server-only";
import { prisma } from "../db";
import { hmac, safeEqual } from "@/lib/tokens";
import { tokenHash } from "./common";
import { sessionSecret } from "@/server/env";

const TOKEN_RE = /^[a-f0-9]{64}$/;

/** Заказ открывается только по криптостойкому токену (не по номеру) — тест 13. */
export async function findOrderIdByToken(token: string): Promise<string | null> {
  if (!TOKEN_RE.test(token)) return null;
  const o = await prisma.order.findUnique({ where: { accessTokenHash: tokenHash(token) }, select: { id: true } });
  return o?.id ?? null;
}

/** Подпись cookie «телефон подтверждён» для показа полных персональных данных. */
export function phoneProofValue(orderId: string, expiresAtMs: number) {
  return `${expiresAtMs}.${hmac(sessionSecret(), `phone-proof:${orderId}:${expiresAtMs}`)}`;
}

export function verifyPhoneProof(orderId: string, value: string | undefined): boolean {
  if (!value) return false;
  const [exp, sig] = value.split(".");
  const expMs = Number(exp);
  if (!expMs || expMs < Date.now()) return false;
  return safeEqual(sig ?? "", hmac(sessionSecret(), `phone-proof:${orderId}:${expMs}`));
}

export function phoneLast4Matches(phone: string, last4: string) {
  const d = phone.replace(/\D/g, "");
  return /^\d{4}$/.test(last4) && safeEqual(d.slice(-4), last4);
}
