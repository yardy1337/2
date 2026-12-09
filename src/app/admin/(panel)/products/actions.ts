"use server";
import { redirect } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { act, bool, int, kop, str } from "@/server/http/action";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { saveImage } from "@/server/storage";
import { AppError } from "@/lib/errors";
import type { ComponentKind, ProductType, PublishStatus } from "@/generated/prisma/enums";

const back = (id: string) => `/admin/products/${id}`;

function slugOk(s: string) {
  if (!/^[a-z0-9-]{2,60}$/.test(s)) throw new AppError("BAD_SLUG", "Адрес страницы: латиница, цифры и дефис, 2–60 символов");
  return s;
}

export async function createProduct(fd: FormData) {
  const u = await requireStaff("ADMIN");
  const type = str(fd, "type") as ProductType;
  if (!["READY", "STANDARD", "ADDON"].includes(type)) throw new Error("bad type");
  const name = str(fd, "name") || "Новый товар";
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
  const p = await prisma.product.create({
    data: { type, name, slug: `${base}-${Date.now().toString(36)}`, status: "DRAFT", ...(type === "READY" ? { inventory: { create: { quantityAvailable: 0 } } } : {}) },
  });
  await audit(prisma, { actorUserId: u.id, action: "product.create", entityType: "Product", entityId: p.id });
  redirect(back(p.id) + "?ok=" + encodeURIComponent("Черновик создан — заполните и опубликуйте"));
}

export async function saveProduct(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff("ADMIN");
    const p = await prisma.product.findUniqueOrThrow({ where: { id }, include: { ingredients: true, images: true } });
    const status = str(fd, "status") as PublishStatus;
    const name = str(fd, "name");
    if (!name) throw new AppError("EMPTY", "Укажите название");
    const basePriceKop = p.type === "STANDARD" ? null : kop(fd, "basePrice");
    if (status === "PUBLISHED") {
      if (p.type !== "STANDARD" && !basePriceKop) throw new AppError("NO_PRICE", "Укажите цену перед публикацией");
      if (p.type === "STANDARD" && p.ingredients.length === 0) throw new AppError("NO_RECIPE", "Добавьте в рецептуру хотя бы один цветок");
      if (p.images.length === 0) throw new AppError("NO_PHOTO", "Добавьте фото перед публикацией");
    }
    const cats = fd.getAll("categories").map(String);
    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          name,
          slug: slugOk(str(fd, "slug")),
          description: str(fd, "description"),
          shortComposition: str(fd, "shortComposition"),
          basePriceKop,
          laborPriceKop: p.type === "STANDARD" ? kop(fd, "labor") : 0,
          prepMinutes: int(fd, "prepMinutes", 60),
          purposes: str(fd, "purposes").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
          isPremium: bool(fd, "isPremium"),
          isPopular: bool(fd, "isPopular"),
          isExamplePhoto: bool(fd, "isExamplePhoto"),
          isDemo: bool(fd, "isDemo"),
          status,
          archivedAt: status === "ARCHIVED" ? new Date() : null,
        },
      });
      await tx.productCategory.deleteMany({ where: { productId: id } });
      if (cats.length) await tx.productCategory.createMany({ data: cats.map((categoryId) => ({ productId: id, categoryId })) });
      if (p.type === "ADDON") {
        const track = bool(fd, "trackStock");
        if (track) await tx.readyInventory.upsert({ where: { productId: id }, create: { productId: id, quantityAvailable: int(fd, "stock") }, update: { quantityAvailable: int(fd, "stock") } });
        else await tx.readyInventory.deleteMany({ where: { productId: id, quantityReserved: 0 } });
      }
      if (p.type === "READY") {
        const inv = await tx.readyInventory.findUnique({ where: { productId: id } });
        const q = int(fd, "stock");
        if (inv && q < inv.quantityReserved) throw new AppError("RESERVED", "Нельзя поставить меньше, чем сейчас в резерве");
        await tx.readyInventory.upsert({ where: { productId: id }, create: { productId: id, quantityAvailable: q }, update: { quantityAvailable: q } });
      }
      await audit(tx, { actorUserId: u.id, action: "product.update", entityType: "Product", entityId: id, diff: { status, basePriceKop } });
    }).catch((e) => {
      if ((e as { code?: string }).code === "P2002") throw new AppError("SLUG_TAKEN", "Такой адрес страницы уже занят");
      throw e;
    });
    return "Товар сохранён";
  });
}

export async function addImage(id: string, fd: FormData) {
  await act(back(id), async () => {
    await requireStaff("ADMIN");
    const f = fd.get("photo");
    if (!(f instanceof File) || f.size === 0) throw new AppError("NO_FILE", "Выберите фото");
    const img = await saveImage(f, "public", "products");
    const hasMain = await prisma.productImage.count({ where: { productId: id, isMain: true } });
    await prisma.productImage.create({ data: { productId: id, storageKey: img.key, width: img.width, height: img.height, isMain: hasMain === 0, sortOrder: Date.now() % 100000 } });
    return "Фото добавлено";
  });
}

export async function setMainImage(id: string, imageId: string) {
  await act(back(id), async () => {
    await requireStaff("ADMIN");
    await prisma.$transaction([
      prisma.productImage.updateMany({ where: { productId: id }, data: { isMain: false } }),
      prisma.productImage.update({ where: { id: imageId }, data: { isMain: true } }),
    ]);
    return "Главное фото выбрано";
  });
}

export async function deleteImage(id: string, imageId: string) {
  await act(back(id), async () => {
    await requireStaff("ADMIN");
    await prisma.productImage.delete({ where: { id: imageId } });
    return "Фото удалено";
  });
}

export async function addIngredient(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff("ADMIN");
    const flowerTypeId = str(fd, "flowerTypeId");
    const allowed = fd.getAll("allowed").map(String);
    const variants = await prisma.flowerVariant.findMany({ where: { id: { in: allowed }, flowerTypeId } });
    if (variants.length === 0) throw new AppError("NO_COLORS", "Отметьте допустимые цвета выбранного цветка");
    const qty = int(fd, "quantity", 1);
    if (qty < 1) throw new AppError("BAD_QTY", "Количество — от 1");
    const def = str(fd, "default");
    const defaultVariantId = variants.some((v) => v.id === def) ? def : variants[0].id;
    const fixed = str(fd, "fixedPrice") ? kop(fd, "fixedPrice") : null;
    await prisma.recipeIngredient.create({
      data: {
        productId: id, flowerTypeId, quantity: qty, isRequired: bool(fd, "isRequired"), defaultVariantId,
        pricingRule: fixed != null ? "FIXED" : "VARIANT_PRICE", fixedPriceKop: fixed, sortOrder: Date.now() % 100000,
        allowedVariants: { create: variants.map((v) => ({ variantId: v.id })) },
      },
    });
    await audit(prisma, { actorUserId: u.id, action: "recipe.add", entityType: "Product", entityId: id });
    return "Цветок добавлен в рецептуру";
  });
}

export async function removeIngredient(id: string, ingId: string) {
  await act(back(id), async () => {
    const u = await requireStaff("ADMIN");
    await prisma.recipeIngredient.delete({ where: { id: ingId } });
    await audit(prisma, { actorUserId: u.id, action: "recipe.remove", entityType: "Product", entityId: id });
    return "Удалено из рецептуры";
  });
}

export async function addComponent(id: string, fd: FormData) {
  await act(back(id), async () => {
    await requireStaff("ADMIN");
    const name = str(fd, "name");
    if (!name) throw new AppError("EMPTY", "Укажите название");
    await prisma.productComponent.create({ data: { productId: id, name, kind: (str(fd, "kind") || "OTHER") as ComponentKind, quantity: int(fd, "quantity", 1), retailPriceKop: kop(fd, "price"), sortOrder: Date.now() % 100000 } });
    return "Компонент добавлен";
  });
}

export async function removeComponent(id: string, compId: string) {
  await act(back(id), async () => {
    await requireStaff("ADMIN");
    await prisma.productComponent.delete({ where: { id: compId } });
    return "Компонент удалён";
  });
}
