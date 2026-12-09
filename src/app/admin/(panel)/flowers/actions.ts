"use server";
import { requireStaff } from "@/server/auth/session";
import { act, bool, kop, str } from "@/server/http/action";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { AppError } from "@/lib/errors";

const B = "/admin/flowers";

async function touch(userId: string) {
  await prisma.settings.update({ where: { id: 1 }, data: { availabilityUpdatedAt: new Date() } });
  void userId;
}

export async function toggleVariant(variantId: string, available: boolean) {
  await act(B, async () => {
    const u = await requireStaff();
    await prisma.flowerVariant.update({ where: { id: variantId }, data: { isAvailable: available, availabilityUpdatedAt: new Date(), availabilityUpdatedBy: u.id } });
    await touch(u.id);
    await audit(prisma, { actorUserId: u.id, action: "flower.availability", entityType: "FlowerVariant", entityId: variantId, diff: { available } });
    return available ? "Отмечено: есть" : "Отмечено: нет";
  });
}

export async function toggleType(typeId: string, available: boolean) {
  await act(B, async () => {
    const u = await requireStaff();
    await prisma.flowerVariant.updateMany({ where: { flowerTypeId: typeId, isActive: true }, data: { isAvailable: available, availabilityUpdatedAt: new Date(), availabilityUpdatedBy: u.id } });
    await touch(u.id);
    await audit(prisma, { actorUserId: u.id, action: "flower.availability.bulk", entityType: "FlowerType", entityId: typeId, diff: { available } });
    return available ? "Все цвета отмечены: есть" : "Все цвета отмечены: нет";
  });
}

export async function saveBulk(fd: FormData) {
  await act(B, async () => {
    const u = await requireStaff();
    const ids = fd.getAll("variantIds").map(String);
    const on = new Set(fd.getAll("available").map(String));
    await prisma.$transaction(async (tx) => {
      for (const id of ids) {
        await tx.flowerVariant.updateMany({ where: { id, isAvailable: !on.has(id) }, data: { isAvailable: on.has(id), availabilityUpdatedAt: new Date(), availabilityUpdatedBy: u.id } });
      }
      await tx.settings.update({ where: { id: 1 }, data: { availabilityUpdatedAt: new Date() } });
      await audit(tx, { actorUserId: u.id, action: "flower.availability.save", entityType: "FlowerVariant", entityId: "*", diff: { available: [...on] } });
    });
    return "Наличие сохранено — каталог обновлён";
  });
}

export async function savePrices(fd: FormData) {
  await act(B + "?prices=1", async () => {
    const u = await requireStaff("ADMIN");
    const ids = fd.getAll("variantIds").map(String);
    await prisma.$transaction(async (tx) => {
      for (const id of ids) {
        const price = kop(fd, `price_${id}`);
        if (price <= 0) throw new AppError("BAD_PRICE", "Цена должна быть больше нуля");
        const prev = await tx.flowerVariant.findUniqueOrThrow({ where: { id } });
        if (prev.retailPriceKop !== price) {
          await tx.flowerVariant.update({ where: { id }, data: { retailPriceKop: price } });
          await audit(tx, { actorUserId: u.id, action: "flower.price", entityType: "FlowerVariant", entityId: id, diff: { from: prev.retailPriceKop, to: price } });
        }
      }
    });
    return "Цены сохранены. Оформленные заказы сохраняют прежнюю цену";
  });
}

export async function addFlower(fd: FormData) {
  await act(B + "?prices=1", async () => {
    const u = await requireStaff("ADMIN");
    const typeName = str(fd, "type");
    const color = str(fd, "color");
    if (!typeName || !color) throw new AppError("EMPTY", "Укажите вид и цвет");
    const price = kop(fd, "price");
    if (price <= 0) throw new AppError("BAD_PRICE", "Укажите розничную цену за штуку");
    const t = await prisma.flowerType.upsert({ where: { name: typeName }, create: { name: typeName }, update: { isActive: true } });
    const exists = await prisma.flowerVariant.findUnique({ where: { flowerTypeId_color: { flowerTypeId: t.id, color } } });
    if (exists) throw new AppError("EXISTS", "Такой цвет уже есть");
    const v = await prisma.flowerVariant.create({ data: { flowerTypeId: t.id, color, retailPriceKop: price, colorHex: str(fd, "hex") || null, isAvailable: bool(fd, "available") } });
    await audit(prisma, { actorUserId: u.id, action: "flower.create", entityType: "FlowerVariant", entityId: v.id });
    return `Добавлено: ${typeName} ${color.toLowerCase()}`;
  });
}

export async function setVariantActive(variantId: string, active: boolean) {
  await act(B + "?prices=1", async () => {
    const u = await requireStaff("ADMIN");
    await prisma.flowerVariant.update({ where: { id: variantId }, data: { isActive: active } });
    await audit(prisma, { actorUserId: u.id, action: "flower.active", entityType: "FlowerVariant", entityId: variantId, diff: { active } });
    return active ? "Цвет снова продаётся" : "Цвет больше не продаётся (скрыт из выбора)";
  });
}
