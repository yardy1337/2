import { z } from "zod";

const id = z.string().min(1).max(64);

export const cartItemSchema = z.object({
  productId: id,
  quantity: z.number().int().min(1).max(20),
  selection: z.record(id, id).default({}),
});

export const cartSchema = z.object({
  items: z.array(cartItemSchema).min(1, "Корзина пуста").max(30),
  promoCode: z.string().trim().max(40).optional().nullable(),
  deliveryMethod: z.enum(["PICKUP", "DELIVERY"]).default("PICKUP"),
  slotId: id.optional().nullable(),
  customerPhone: z.string().max(32).optional().nullable(),
});
export type CartInput = z.infer<typeof cartSchema>;

const trimmed = (max: number) => z.string().trim().max(max);
const optText = (max: number) => trimmed(max).optional().nullable().transform((v) => (v ? v : null));

export const checkoutSchema = cartSchema.extend({
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{22,128}$/, "Неверный ключ запроса"),
  customerName: trimmed(80).min(1, "Укажите имя"),
  customerPhone: trimmed(32).min(5, "Укажите телефон"),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Выберите дату"),
  slotId: id,
  deliveryAddress: optText(300),
  recipientName: optText(80),
  recipientPhone: optText(32),
  cardText: optText(500),
  floristComment: optText(1000),
  consentPd: z.literal(true, { message: "Нужно согласие на обработку персональных данных" }),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const customRequestSchema = z.object({
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{22,128}$/),
  budgetRub: z.coerce.number().int().min(500, "Минимальный бюджет — 500 ₽").max(1_000_000),
  preferredFlowers: trimmed(300).default(""),
  preferredColors: trimmed(300).default(""),
  occasion: trimmed(200).default(""),
  sizeNotes: trimmed(300).default(""),
  addonsWanted: trimmed(300).default(""),
  comment: trimmed(1000).default(""),
  customerName: trimmed(80).min(1, "Укажите имя"),
  customerPhone: trimmed(32).min(5, "Укажите телефон"),
  deliveryMethod: z.enum(["PICKUP", "DELIVERY"]),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Выберите дату"),
  slotId: id,
  deliveryAddress: optText(300),
  recipientName: optText(80),
  recipientPhone: optText(32),
  cardText: optText(500),
  consentPd: z.literal(true, { message: "Нужно согласие на обработку персональных данных" }),
});

/** Первая ошибка Zod — человеческим языком. */
export function zodMessage(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Проверьте заполнение формы";
}
