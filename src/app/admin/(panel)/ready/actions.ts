"use server";
import { requireStaff } from "@/server/auth/session";
import { act, int, kop, str } from "@/server/http/action";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { saveImage } from "@/server/storage";
import { sellOffline } from "@/server/inventory/ready";
import { releaseReservations } from "@/server/inventory/ready";
import { transitionOrder } from "@/server/orders/transition";
import { notifyStaff } from "@/server/notifications";
import { formatOrderNumber } from "@/server/orders/common";
import { AppError } from "@/lib/errors";
import { randomToken } from "@/lib/tokens";

const B = "/admin/ready";

function slugify(s: string) {
  const map: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ы: "y", э: "e", ю: "yu", я: "ya" };
  return s.toLowerCase().split("").map((c) => map[c] ?? c).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";
}


/** Быстрое добавление готового букета: фото, название, цена, состав, количество (ТЗ §12.4). */
export async function quickAdd(fd: FormData) {
  await act(B, async () => {
    const u = await requireStaff();
    const name = str(fd, "name");
    const price = kop(fd, "price");
    const qty = int(fd, "qty", 1);
    if (!name) throw new AppError("EMPTY", "Укажите название");
    if (price <= 0) throw new AppError("BAD_PRICE", "Укажите цену");
    if (qty < 1 || qty > 50) throw new AppError("BAD_QTY", "Количество — от 1 до 50");
    const f = fd.get("photo");
    if (!(f instanceof File) || f.size === 0) throw new AppError("NO_PHOTO", "Добавьте фото букета — покупатель должен видеть реальный товар");
    const img = await saveImage(f, "public", "products");
    const readyCat = await prisma.catalogCategory.findUnique({ where: { slug: "ready" } });
    const p = await prisma.product.create({
      data: {
        slug: `${slugify(name)}-${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "x")}`,
        type: "READY", name, basePriceKop: price, shortComposition: str(fd, "composition"), description: str(fd, "composition"), prepMinutes: 0, status: "PUBLISHED",
        images: { create: [{ storageKey: img.key, isMain: true, width: img.width, height: img.height }] },
        inventory: { create: { quantityAvailable: qty } },
        ...(readyCat ? { categories: { create: [{ categoryId: readyCat.id }] } } : {}),
      },
    });
    await audit(prisma, { actorUserId: u.id, action: "ready.create", entityType: "Product", entityId: p.id, diff: { price, qty } });
    return `«${name}» на витрине`;
  });
}

/**
 * «Продан» в магазине (ТЗ §5.3). Если свободных экземпляров нет, но кто-то оплачивает онлайн —
 * force: резерв снимается, онлайн-заказ уходит на ручное урегулирование.
 */
export async function soldOffline(productId: string, fd: FormData) {
  await act(B, async () => {
    const u = await requireStaff();
    const force = str(fd, "force") === "1";
    const msg = await prisma.$transaction(async (tx) => {
      if (await sellOffline(tx, productId)) {
        await audit(tx, { actorUserId: u.id, action: "ready.soldOffline", entityType: "Product", entityId: productId });
        return "Отмечено: продан в магазине";
      }
      const res = await tx.reservation.findFirst({ where: { productId, status: "ACTIVE" }, include: { order: true }, orderBy: { createdAt: "desc" } });
      if (!res) throw new AppError("NONE", "Свободных экземпляров нет");
      if (!force) throw new AppError("RESERVED", `Последний экземпляр сейчас оплачивает покупатель (заказ ${formatOrderNumber(res.order.number)}). Если букет уже продан в магазине — нажмите «Продан всё равно».`);
      await releaseReservations(tx, res.orderId);
      await tx.$executeRaw`UPDATE "ReadyInventory" SET "quantityAvailable" = GREATEST("quantityAvailable" - 1, "quantityReserved") WHERE "productId" = ${productId}`;
      await transitionOrder(tx, res.orderId, "ISSUE", { type: "STAFF", userId: u.id }, { note: "Готовый букет продан в магазине во время онлайн-оплаты — предложите замену или оформите возврат" });
      await notifyStaff(tx, "ORDER_ISSUE", `Заказ ${formatOrderNumber(res.order.number)}: букет продан в магазине`, res.orderId);
      await audit(tx, { actorUserId: u.id, action: "ready.soldOffline.force", entityType: "Product", entityId: productId, diff: { orderId: res.orderId } });
      return "Отмечено: продан. Онлайн-заказ переведён в «Проблемные»";
    });
    return msg;
  });
}

export async function setQty(productId: string, fd: FormData) {
  await act(B, async () => {
    const u = await requireStaff();
    const qty = int(fd, "qty");
    const inv = await prisma.readyInventory.findUniqueOrThrow({ where: { productId } });
    if (qty < inv.quantityReserved) throw new AppError("RESERVED", `Сейчас ${inv.quantityReserved} шт. в резерве у покупателей — меньше поставить нельзя`);
    await prisma.readyInventory.update({ where: { productId }, data: { quantityAvailable: qty } });
    await audit(prisma, { actorUserId: u.id, action: "ready.qty", entityType: "Product", entityId: productId, diff: { qty } });
    return "Количество обновлено";
  });
}

export async function archiveReady(productId: string) {
  await act(B, async () => {
    const u = await requireStaff();
    await prisma.product.update({ where: { id: productId }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    await audit(prisma, { actorUserId: u.id, action: "ready.archive", entityType: "Product", entityId: productId });
    return "Снято с витрины";
  });
}
