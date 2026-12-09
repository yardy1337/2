import { z } from "zod";
import { AppError } from "@/lib/errors";
import { handler, readJson } from "@/server/http/api";
import { rateLimit } from "@/server/rate-limit";
import { findOrderIdByToken } from "@/server/orders/access";
import { customerCancel } from "@/server/orders/approval";

export const POST = handler(async (req: Request, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  const orderId = await findOrderIdByToken(token);
  if (!orderId) throw new AppError("NOT_FOUND", "Заказ не найден", 404);
  await rateLimit(`cancel:${orderId}`, 5, 3600);
  const { reason } = z.object({ reason: z.string().trim().max(500).default("") }).parse(await readJson(req));
  return customerCancel(orderId, reason);
});
