import { AppError } from "@/lib/errors";
import { handler, clientIp } from "@/server/http/api";
import { rateLimit } from "@/server/rate-limit";
import { findOrderIdByToken } from "@/server/orders/access";
import { createPaymentForOrder } from "@/server/payments/service";

export const POST = handler(async (req: Request, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  const orderId = await findOrderIdByToken(token);
  if (!orderId) throw new AppError("NOT_FOUND", "Заказ не найден", 404);
  await rateLimit(`pay:${clientIp(req)}`, 20, 600);
  return { paymentUrl: await createPaymentForOrder(orderId) };
});
