import { prisma } from "@/server/db";
import { addDays, shopDate } from "@/lib/time";
import { dateOnly } from "@/lib/time";
import { randomToken } from "@/lib/tokens";
import { hashPassword } from "@/server/auth/password";
import type { CheckoutInput } from "@/lib/validation";

export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

export const tomorrow = () => addDays(shopDate(), 1);

export async function seedFixtures(opts: { slotCapacity?: number; readyQty?: number } = {}) {
  await prisma.settings.create({ data: { id: 1, reservationMinutes: 15, deliveryBasePriceKop: 25000, minPrepMinutes: 60 } });
  const seller = await prisma.user.create({ data: { login: "seller", name: "Продавец", role: "SELLER", passwordHash: await hashPassword("seller-password-1") } });
  const admin = await prisma.user.create({ data: { login: "admin", name: "Владелец", role: "ADMIN", passwordHash: await hashPassword("admin-password-1") } });

  const rose = await prisma.flowerType.create({ data: { name: "Роза" } });
  const chr = await prisma.flowerType.create({ data: { name: "Хризантема" } });
  const roseRed = await prisma.flowerVariant.create({ data: { flowerTypeId: rose.id, color: "Красная", retailPriceKop: 30000 } });
  const roseWhite = await prisma.flowerVariant.create({ data: { flowerTypeId: rose.id, color: "Белая", retailPriceKop: 28000 } });
  const chrWhite = await prisma.flowerVariant.create({ data: { flowerTypeId: chr.id, color: "Белая", retailPriceKop: 20000 } });

  const catPremium = await prisma.catalogCategory.create({ data: { slug: "premium", name: "Премиум" } });
  const catGifts = await prisma.catalogCategory.create({ data: { slug: "gifts", name: "Подарки" } });

  const nezhnost = await prisma.product.create({
    data: {
      slug: "nezhnost", type: "STANDARD", name: "Нежность", laborPriceKop: 20000, status: "PUBLISHED",
      ingredients: {
        create: [
          { flowerTypeId: rose.id, defaultVariantId: roseRed.id, quantity: 5, allowedVariants: { create: [{ variantId: roseRed.id }, { variantId: roseWhite.id }] } },
          { flowerTypeId: chr.id, defaultVariantId: chrWhite.id, quantity: 4, allowedVariants: { create: [{ variantId: chrWhite.id }] } },
        ],
      },
      components: { create: [{ name: "Упаковка", kind: "PACKAGING", retailPriceKop: 15000 }] },
    },
  });
  const premium = await prisma.product.create({
    data: {
      slug: "premium-101", type: "STANDARD", name: "Премиум", isPremium: true, laborPriceKop: 50000, status: "PUBLISHED",
      categories: { create: [{ categoryId: catPremium.id }] },
      ingredients: { create: [{ flowerTypeId: rose.id, defaultVariantId: roseRed.id, quantity: 15, allowedVariants: { create: [{ variantId: roseRed.id }] } }] },
    },
  });
  const ready = await prisma.product.create({
    data: { slug: "ready-1", type: "READY", name: "Готовый букет", basePriceKop: 300000, status: "PUBLISHED", inventory: { create: { quantityAvailable: opts.readyQty ?? 1 } } },
  });
  const bear = await prisma.product.create({
    data: { slug: "bear", type: "ADDON", name: "Мишка", basePriceKop: 120000, status: "PUBLISHED", categories: { create: [{ categoryId: catGifts.id }] } },
  });
  await prisma.promotion.create({
    data: {
      name: "Мишка −30% к премиум-букету", triggerPremium: true, targetProductId: bear.id, discountType: "PERCENT", discountValue: 30,
      startsAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 30 * 86400000),
    },
  });
  const date = tomorrow();
  const slot = await prisma.deliverySlot.create({ data: { date: dateOnly(date), startTime: "12:00", endTime: "14:00", capacity: opts.slotCapacity ?? 50 } });
  const slot2 = await prisma.deliverySlot.create({ data: { date: dateOnly(date), startTime: "14:00", endTime: "16:00", capacity: 50 } });
  return { seller, admin, rose, chr, roseRed, roseWhite, chrWhite, nezhnost, premium, ready, bear, slot, slot2, date, catPremium, catGifts };
}

export type Fx = Awaited<ReturnType<typeof seedFixtures>>;

export function checkout(fx: Fx, items: CheckoutInput["items"], over: Partial<CheckoutInput> = {}): CheckoutInput {
  return {
    idempotencyKey: randomToken(24),
    items,
    deliveryMethod: "PICKUP",
    slotId: fx.slot.id,
    deliveryDate: fx.date,
    customerName: "Тестовый покупатель",
    customerPhone: "+7 913 000-00-01",
    consentPd: true,
    promoCode: null,
    deliveryAddress: null,
    recipientName: null,
    recipientPhone: null,
    cardText: null,
    floristComment: null,
    ...over,
  };
}
