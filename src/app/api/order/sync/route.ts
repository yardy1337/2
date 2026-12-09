import { z } from "zod";
import { AppError } from "@/lib/errors";
import { handler, readJson, clientIp } from "@/server/http/api";
import { rateLimit } from "@/server/rate-limit";
import { findOrderIdByToken } from "@/server/orders/access";
import { syncOrderPayments } from "@/server/payments/service";
import { prisma } from "@/server/db";

/**
 * Покупатель вернулся со страницы оплаты: сервер САМ спрашивает статус у провайдера.
 * Сам факт возврата ничего не меняет (ТЗ §9.4).
 */
export const POST = handler(async (req: Request) => {
  await rateLimit(`sync:${clientIp(req)}`, 60, 600);
  const { token } = z.object({ token: z.string() }).parse(await readJson(req));
  const orderId = await findOrderIdByToken(token);
  if (!orderId) throw new AppError("NOT_FOUND", "Заказ не найден", 404);
  await syncOrderPayments(orderId);
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { paymentStatus: true, fulfillmentStatus: true } });
  return o;
});
