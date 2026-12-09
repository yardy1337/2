"use server";
import { requireStaff } from "@/server/auth/session";
import { act, bool, int, kop, str } from "@/server/http/action";
import { confirmOrder, proposeChanges, rejectOrder, staffSetStatus } from "@/server/orders/approval";
import { createRefund, syncOrderPayments } from "@/server/payments/service";
import { saveImage } from "@/server/storage";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { shopDateTimeToUtc } from "@/lib/time";
import { AppError } from "@/lib/errors";
import type { FulfillmentStatus } from "@/generated/prisma/enums";

const back = (id: string) => `/admin/orders/${id}`;

function readyAtFrom(fd: FormData) {
  const d = str(fd, "readyDate");
  const t = str(fd, "readyTime");
  return d && t ? shopDateTimeToUtc(d, t) : null;
}

export async function confirmAction(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff();
    await confirmOrder(id, u.id, { readyAt: readyAtFrom(fd), expectedVersion: int(fd, "version") });
    return "Заказ подтверждён — покупатель может оплатить";
  });
}

export async function proposeAction(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff();
    const items = [];
    for (let i = 0; i < 40; i++) {
      if (!fd.has(`name_${i}`)) continue;
      const name = str(fd, `name_${i}`);
      if (!name || bool(fd, `remove_${i}`)) continue;
      items.push({
        name,
        composition: str(fd, `comp_${i}`),
        quantity: int(fd, `qty_${i}`, 1),
        unitPriceKop: kop(fd, `price_${i}`),
        productId: str(fd, `pid_${i}`) || null,
        productType: (str(fd, `ptype_${i}`) || "CUSTOM") as "READY" | "STANDARD" | "CUSTOM" | "ADDON",
        tracksStock: str(fd, `stock_${i}`) === "1",
      });
    }
    if (!items.length) throw new AppError("EMPTY", "Добавьте хотя бы одну позицию");
    await proposeChanges(id, u.id, { items, discountKop: kop(fd, "discount"), deliveryPriceKop: kop(fd, "delivery"), readyAt: readyAtFrom(fd), message: str(fd, "message") });
    return "Предложение отправлено покупателю";
  });
}

export async function rejectAction(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff();
    await rejectOrder(id, u.id, str(fd, "reason"));
    return "Заказ отклонён";
  });
}

export async function statusAction(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff();
    await staffSetStatus(id, u.id, str(fd, "to") as FulfillmentStatus, str(fd, "note") || undefined, int(fd, "version"));
    return "Статус изменён";
  });
}

export async function photoAction(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff();
    const f = fd.get("photo");
    if (!(f instanceof File) || f.size === 0) throw new AppError("NO_FILE", "Выберите фото");
    const { key } = await saveImage(f, "public", "orders");
    await prisma.orderPhoto.create({ data: { orderId: id, storageKey: key, uploadedById: u.id } });
    await audit(prisma, { actorUserId: u.id, action: "order.photo", entityType: "Order", entityId: id });
    return "Фото добавлено — покупатель увидит его на странице заказа";
  });
}

export async function refundAction(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff("ADMIN");
    const r = await createRefund(id, u.id, kop(fd, "amount"), str(fd, "reason"), bool(fd, "cancel"));
    return r.status === "SUCCEEDED" ? "Возврат подтверждён платёжным сервисом" : r.status === "PENDING" ? "Возврат отправлен — ждём подтверждения платёжного сервиса" : "Платёжный сервис отклонил возврат";
  });
}

export async function syncAction(id: string) {
  await act(back(id), async () => {
    await requireStaff();
    await syncOrderPayments(id);
    return "Статус оплаты сверен с платёжным сервисом";
  });
}

export async function dismissCancelRequestAction(id: string, fd: FormData) {
  await act(back(id), async () => {
    const u = await requireStaff();
    const note = str(fd, "note");
    if (!note) throw new AppError("NO_NOTE", "Напишите, о чём договорились с покупателем");
    await prisma.$transaction(async (tx) => {
      const o = await tx.order.update({ where: { id }, data: { cancelRequestedAt: null } });
      await tx.orderStatusHistory.create({ data: { orderId: id, field: "FULFILLMENT", fromStatus: o.fulfillmentStatus, toStatus: o.fulfillmentStatus, actorType: "STAFF", actorUserId: u.id, note: "Запрос отмены закрыт: " + note } });
      await audit(tx, { actorUserId: u.id, action: "order.cancelRequest.close", entityType: "Order", entityId: id, diff: { note } });
    });
    return "Запрос закрыт";
  });
}
