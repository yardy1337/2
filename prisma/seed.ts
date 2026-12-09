/**
 * Демонстрационные данные (ТЗ §22). ВСЕ цены и изображения — тестовые (isDemo = true),
 * в рабочий каталог без проверки не публикуются. Персональные данные — вымышленные.
 * Запуск: npm run db:seed   (запрещён при NODE_ENV=production)
 */
import "dotenv/config";
import { prisma } from "@/server/db";
import { hashPassword } from "@/server/auth/password";
import { generateSlots } from "@/server/delivery/slots";
import { createOrder } from "@/server/orders/create";
import { confirmOrder, proposeChanges, staffSetStatus } from "@/server/orders/approval";
import { createPaymentForOrder, handleWebhook } from "@/server/payments/service";
import { TestPaymentProvider } from "@/server/payments/test-provider";
import { addDays, shopDate } from "@/lib/time";
import { randomToken } from "@/lib/tokens";
import type { CheckoutInput } from "@/lib/validation";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_SEED_IN_PROD !== "true") {
  console.error("Seed запрещён в production");
  process.exit(1);
}

const rub = (r: number) => r * 100;

async function reset() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

async function main() {
  await reset();
  await prisma.settings.create({
    data: {
      id: 1,
      phone: "", // ТРЕБУЕТ_ЗАПОЛНЕНИЯ
      workingHours: "Ежедневно 9:00–20:00 (уточнить)",
      deliveryZoneText: "с. Александровское (уточнить границы зоны доставки)",
      deliveryBasePriceKop: rub(250),
    },
  });

  // ── Сотрудники (только для локальной разработки) ──
  const adminPass = process.env.SEED_ADMIN_PASSWORD || randomToken(9);
  const sellerPass = process.env.SEED_SELLER_PASSWORD || randomToken(9);
  const admin = await prisma.user.create({ data: { login: "admin", name: "Владелец (демо)", role: "ADMIN", passwordHash: await hashPassword(adminPass) } });
  const seller = await prisma.user.create({ data: { login: "florist", name: "Флорист (демо)", role: "SELLER", passwordHash: await hashPassword(sellerPass) } });

  // ── Категории (ТЗ §4.2) ──
  const catDefs = [
    ["alenkiy", "Аленький цветочек"], ["ready", "Готовые букеты"], ["standard", "Стандартные букеты"], ["premium", "Премиум-букеты"], ["seasonal", "Сезонные цветы"],
    ["exotic", "Экзотические цветы"], ["baskets", "Цветочные корзины"], ["plants", "Горшечные растения"], ["gift-sets", "Подарочные наборы"],
    ["gifts", "Сувениры и дополнительные товары"], ["custom", "Индивидуальный заказ"],
  ] as const;
  const cat: Record<string, string> = {};
  for (const [i, [slug, name]] of catDefs.entries()) cat[slug] = (await prisma.catalogCategory.create({ data: { slug, name, sortOrder: i } })).id;

  // ── 10 видов цветов и расцветки (цены — ТЕСТОВЫЕ) ──
  const flowerDefs: [string, [string, string, number][]][] = [
    ["Роза", [["Красная", "#b3263a", 300], ["Белая", "#f4f1ea", 280], ["Розовая", "#e7a1b0", 290], ["Кремовая", "#efe0c0", 290]]],
    ["Хризантема", [["Белая", "#f6f3ea", 200], ["Жёлтая", "#e8c34a", 190], ["Сиреневая", "#b69ac8", 210]]],
    ["Альстромерия", [["Розовая", "#e8a3b3", 180], ["Белая", "#f3efe6", 180]]],
    ["Тюльпан", [["Красный", "#c8323c", 150], ["Жёлтый", "#efc94c", 150], ["Белый", "#f5f2ea", 150]]],
    ["Эустома", [["Белая", "#f6f3ec", 250], ["Сиреневая", "#a98bc6", 260]]],
    ["Гвоздика", [["Красная", "#b8283a", 120], ["Розовая", "#e7a6b5", 120]]],
    ["Гербера", [["Оранжевая", "#ec8a3a", 170], ["Розовая", "#e5899c", 170]]],
    ["Лилия", [["Белая", "#f5f3ec", 420]]],
    ["Пион", [["Розовый", "#e9a0b2", 450], ["Белый", "#f6f1e8", 450]]],
    ["Гипсофила", [["Белая", "#f8f6f0", 140]]],
  ];
  const v: Record<string, string> = {}; // "Роза/Красная" → id
  const ft: Record<string, string> = {};
  for (const [i, [name, colors]] of flowerDefs.entries()) {
    const t = await prisma.flowerType.create({ data: { name, sortOrder: i } });
    ft[name] = t.id;
    for (const [color, hex, price] of colors) {
      v[`${name}/${color}`] = (await prisma.flowerVariant.create({ data: { flowerTypeId: t.id, color, colorHex: hex, retailPriceKop: rub(price) } })).id;
    }
  }
  // Пример из ТЗ: розовые розы и жёлтые хризантемы отсутствуют
  await prisma.flowerVariant.updateMany({ where: { id: { in: [v["Роза/Розовая"], v["Пион/Белый"]] } }, data: { isAvailable: false } });

  // ── 10 типовых букетов ──
  type Ing = [string, string[], number, boolean?];
  const standard: { slug: string; name: string; desc: string; img: string; labor: number; pack: number; ings: Ing[]; cats: string[]; premium?: boolean; popular?: boolean; purposes: string[]; prep?: number; photo?: string }[] = [
    { slug: "nezhnost", name: "Нежность", desc: "Классическое сочетание роз и хризантем.", img: "bouquet-1", labor: 200, pack: 150, ings: [["Роза", ["Красная", "Белая", "Розовая"], 5], ["Хризантема", ["Белая"], 4]], cats: ["standard"], popular: true, purposes: ["день рождения", "без повода"] },
    { slug: "utro", name: "Утро", desc: "Светлый букет из тюльпанов с гипсофилой.", img: "bouquet-2", labor: 150, pack: 120, ings: [["Тюльпан", ["Белый", "Жёлтый"], 9], ["Гипсофила", ["Белая"], 2]], cats: ["standard", "seasonal"], purposes: ["8 марта", "без повода"] },
    { slug: "mama", name: "Для мамы", desc: "Тёплый букет из альстромерий и эустомы.", img: "bouquet-3", labor: 200, pack: 150, ings: [["Альстромерия", ["Розовая", "Белая"], 5], ["Эустома", ["Белая", "Сиреневая"], 3]], cats: ["standard"], popular: true, purposes: ["день матери", "день рождения"] },
    { slug: "solnce", name: "Солнце", desc: "Яркие герберы и жёлтые хризантемы.", img: "bouquet-4", labor: 150, pack: 120, ings: [["Гербера", ["Оранжевая"], 5], ["Хризантема", ["Жёлтая"], 3]], cats: ["standard"], purposes: ["день рождения"] },
    { slug: "klassika", name: "Классика", desc: "Гвоздики с гипсофилой.", img: "bouquet-5", labor: 100, pack: 100, ings: [["Гвоздика", ["Красная", "Розовая"], 7], ["Гипсофила", ["Белая"], 1]], cats: ["standard"], purposes: ["юбилей", "9 мая"] },
    { slug: "lilii", name: "Белые лилии", desc: "Лилии и эустома в крафтовой упаковке.", img: "bouquet-2", labor: 250, pack: 180, ings: [["Лилия", ["Белая"], 3], ["Эустома", ["Белая"], 3]], cats: ["standard", "premium"], premium: true, purposes: ["свадьба", "юбилей"] },
    { slug: "premium-101", name: "Премиум 25 роз", desc: "Большой букет из 25 роз одного цвета.", img: "bouquet-1", labor: 500, pack: 300, ings: [["Роза", ["Красная", "Белая", "Кремовая"], 25]], cats: ["premium"], premium: true, popular: true, purposes: ["свадьба", "годовщина"], prep: 120 },
    { slug: "pion", name: "Пионы", desc: "Сезонный букет из пионов.", img: "bouquet-3", labor: 250, pack: 180, ings: [["Пион", ["Розовый", "Белый"], 7]], cats: ["seasonal", "premium"], premium: true, purposes: ["день рождения"] },
    { slug: "korzina-roz", name: "Корзина с розами", desc: "Розы и альстромерии в плетёной корзине.", img: "basket-1", labor: 400, pack: 600, ings: [["Роза", ["Красная", "Кремовая"], 15], ["Альстромерия", ["Белая"], 5]], cats: ["baskets", "premium"], premium: true, purposes: ["юбилей"], prep: 120 },
    { slug: "mini", name: "Мини-комплимент", desc: "Небольшой букет из трёх роз.", img: "bouquet-5", labor: 80, pack: 70, ings: [["Роза", ["Красная", "Белая", "Розовая"], 3], ["Гипсофила", ["Белая"], 1, false]], cats: ["standard"], purposes: ["без повода"] },
  ];
  // Фирменный букет «Аленький цветочек»: только алые розы, по количеству (раздел на главной)
  for (const n of [5, 9, 15, 25, 51]) {
    const word = n % 10 === 1 && n % 100 !== 11 ? "роза" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "розы" : "роз";
    standard.push({
      slug: `alenkiy-${n}`, name: `Аленький цветочек · ${n} ${word}`, photo: "premium-101", img: "bouquet-1",
      desc: "Фирменный букет лавки: алые розы одного сорта, атласная лента цвета киновари и открытка с вашими словами.",
      labor: n <= 9 ? 150 : n <= 25 ? 300 : 600, pack: n <= 9 ? 150 : n <= 25 ? 250 : 450, ings: [["Роза", ["Красная"], n]],
      cats: n >= 25 ? ["alenkiy", "premium"] : ["alenkiy"], premium: n >= 25, purposes: ["любимой", "годовщина", "без повода"], prep: n >= 25 ? 120 : 90,
    });
  }
  const productIds: Record<string, string> = {};
  for (const s of standard) {
    const p = await prisma.product.create({
      data: {
        slug: s.slug, type: "STANDARD", name: s.name, description: s.desc + " Цены демонстрационные.", laborPriceKop: rub(s.labor), prepMinutes: s.prep ?? 90,
        isPremium: !!s.premium, isPopular: !!s.popular, purposes: s.purposes, status: "PUBLISHED", isDemo: true, isExamplePhoto: true,
        categories: { create: s.cats.map((c) => ({ categoryId: cat[c] })) },
        images: { create: [{ storageKey: `static:/demo/${s.photo ?? s.slug}.webp`, isMain: true }] },
        components: { create: [{ name: s.cats.includes("baskets") ? "Корзина" : "Упаковка", kind: "PACKAGING", retailPriceKop: rub(s.pack) }, { name: "Лента", kind: "RIBBON", retailPriceKop: rub(30) }] },
      },
    });
    productIds[s.slug] = p.id;
    for (const [i, [flower, colors, qty, required]] of s.ings.entries()) {
      await prisma.recipeIngredient.create({
        data: {
          productId: p.id, flowerTypeId: ft[flower], defaultVariantId: v[`${flower}/${colors[0]}`], quantity: qty, isRequired: required ?? true, sortOrder: i,
          allowedVariants: { create: colors.map((c) => ({ variantId: v[`${flower}/${c}`] })) },
        },
      });
    }
  }

  // ── 5 готовых букетов ──
  const ready = [
    ["ready-osen", "Осенний вальс", "хризантемы, альстромерии, эвкалипт", 2400, 1, "bouquet-4"],
    ["ready-rozy-7", "7 красных роз", "розы красные × 7, гипсофила", 2600, 2, "bouquet-1"],
    ["ready-tulpany", "Тюльпаны микс", "тюльпаны × 15", 2300, 1, "bouquet-2"],
    ["ready-korzinka", "Корзинка «Уют»", "герберы, хризантемы, зелень", 3900, 1, "basket-2"],
    ["ready-eustoma", "Эустома и розы", "эустома × 5, розы кремовые × 5", 3500, 1, "bouquet-3"],
  ] as const;
  for (const [slug, name, comp, price, qty] of ready) {
    productIds[slug] = (await prisma.product.create({
      data: {
        slug, type: "READY", name, shortComposition: comp, description: `Собран и ждёт в магазине. Состав: ${comp}. Цена демонстрационная.`, basePriceKop: rub(price), prepMinutes: 0,
        status: "PUBLISHED", isDemo: true, categories: { create: [{ categoryId: cat.ready }, ...(slug === "ready-korzinka" ? [{ categoryId: cat.baskets }] : [])] },
        images: { create: [{ storageKey: `static:/demo/${slug}.webp`, isMain: true }] }, inventory: { create: { quantityAvailable: qty } },
      },
    })).id;
  }

  // ── 5 подарков ──
  const addons = [
    ["mishka", "Плюшевый медведь", 1200, "gift-1"], ["konfety", "Конфеты в коробке", 650, "gift-2"], ["chai", "Подарочный чай", 450, "gift-3"],
    ["otkrytka", "Открытка", 100, "gift-2"], ["fikus", "Фикус в горшке", 1500, "plant-1"],
  ] as const;
  for (const [slug, name, price] of addons) {
    productIds[slug] = (await prisma.product.create({
      data: {
        slug, type: "ADDON", name, basePriceKop: rub(price), status: "PUBLISHED", isDemo: true, prepMinutes: 0, description: "Цена демонстрационная.",
        categories: { create: [{ categoryId: slug === "fikus" ? cat.plants : cat.gifts }, ...(slug === "mishka" || slug === "konfety" ? [{ categoryId: cat["gift-sets"] }] : [])] },
        images: { create: [{ storageKey: `static:/demo/${slug}.svg`, isMain: true }] },
      },
    })).id;
  }

  // ── 2 акции + промокод ──
  const now = Date.now();
  await prisma.promotion.create({
    data: { name: "Медведь −30% к премиум-букету", description: "При покупке премиум-букета — специальная цена на плюшевого медведя", triggerPremium: true, targetProductId: productIds.mishka, discountType: "PERCENT", discountValue: 30, startsAt: new Date(now - 86400000), endsAt: new Date(now + 60 * 86400000), isDemo: true },
  });
  await prisma.promotion.create({
    data: { name: "Открытка в подарок к готовому букету", description: "Открытка за 1 ₽ к любому готовому букету", triggerCategoryId: cat.ready, targetProductId: productIds.otkrytka, discountType: "AMOUNT", discountValue: rub(99), startsAt: new Date(now - 86400000), endsAt: new Date(now + 60 * 86400000), isDemo: true },
  });
  await prisma.promoCode.create({ data: { code: "ТЕСТ10", discountType: "PERCENT", discountValue: 10, minOrderKop: rub(1500), maxUses: 100, perPhoneLimit: 1 } });

  // ── Интервалы: ежедневно 4 интервала по 4 заказа ──
  for (let wd = 1; wd <= 7; wd++) {
    for (const [s, e] of [["10:00", "12:00"], ["12:00", "14:00"], ["14:00", "17:00"], ["17:00", "20:00"]]) {
      await prisma.deliverySlotTemplate.create({ data: { weekday: wd, startTime: s, endTime: e, capacity: 4 } });
    }
  }
  await generateSlots(prisma, shopDate());

  // ── Несколько заказов в разных статусах (вымышленные покупатели) ──
  const date = addDays(shopDate(), 1);
  const slots = await prisma.deliverySlot.findMany({ where: { date: new Date(date + "T00:00:00Z") }, orderBy: { startTime: "asc" } });
  const base = (i: number, items: CheckoutInput["items"], over: Partial<CheckoutInput> = {}): CheckoutInput => ({
    idempotencyKey: randomToken(24), items, deliveryMethod: "PICKUP", slotId: slots[i % slots.length].id, deliveryDate: date,
    customerName: `Тестовый покупатель ${i + 1}`, customerPhone: `+7900000000${i}`, consentPd: true, promoCode: null, deliveryAddress: null,
    recipientName: null, recipientPhone: null, cardText: i % 2 ? "С днём рождения!" : null, floristComment: null, ...over,
  });
  const provider = new TestPaymentProvider();
  const pay = async (orderId: string) => {
    await createPaymentForOrder(orderId);
    const p = await prisma.payment.findFirstOrThrow({ where: { orderId, status: "PENDING" } });
    const { body, signature } = await provider.simulate(p.externalId!, "succeeded");
    await handleWebhook("test", body, new Headers({ "x-test-signature": signature }), null);
  };
  const links: string[] = [];
  const o1 = await createOrder(base(0, [{ productId: productIds.nezhnost, quantity: 1, selection: {} }])); // ждёт подтверждения
  links.push(`Ждёт подтверждения: /order/${o1.accessToken}`);
  const o2 = await createOrder(base(1, [{ productId: productIds.mama, quantity: 1, selection: {} }, { productId: productIds.konfety, quantity: 1, selection: {} }], { deliveryMethod: "DELIVERY", deliveryAddress: "ул. Тестовая, 1 (вымышленный адрес)" }));
  await confirmOrder(o2.orderId, seller.id); // можно оплачивать
  links.push(`Можно оплачивать: /order/${o2.accessToken}`);
  const o3 = await createOrder(base(2, [{ productId: productIds.solnce, quantity: 1, selection: {} }]));
  await prisma.flowerVariant.update({ where: { id: v["Хризантема/Жёлтая"] }, data: { isAvailable: false } });
  await proposeChanges(o3.orderId, seller.id, { items: [{ name: "Солнце (хризантемы белые вместо жёлтых)", composition: "Гербера оранжевая × 5, хризантема белая × 3", quantity: 1, unitPriceKop: rub(1740), productType: "STANDARD", tracksStock: false }], discountKop: 0, deliveryPriceKop: 0, message: "Жёлтых хризантем нет, предлагаем белые", readyAt: null });
  links.push(`Ждёт ответа на изменения: /order/${o3.accessToken}`);
  const o4 = await createOrder(base(3, [{ productId: productIds["ready-rozy-7"], quantity: 1, selection: {} }]));
  await pay(o4.orderId); // оплачен, готов
  links.push(`Оплачен, готов: /order/${o4.accessToken}`);
  const o5 = await createOrder(base(4, [{ productId: productIds.klassika, quantity: 1, selection: {} }]));
  await confirmOrder(o5.orderId, seller.id);
  await pay(o5.orderId);
  await staffSetStatus(o5.orderId, seller.id, "ASSEMBLING");
  links.push(`Собирается: /order/${o5.accessToken}`);

  console.log("\n✔ Демо-данные созданы (все помечены как тестовые).");
  console.log("\nВход в панель магазина: /admin/login");
  console.log(`  владелец: admin / ${adminPass}`);
  console.log(`  флорист:  florist / ${sellerPass}`);
  console.log("\nДемо-заказы (ссылки покупателя):");
  for (const l of links) console.log("  " + l);
  void admin;
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
