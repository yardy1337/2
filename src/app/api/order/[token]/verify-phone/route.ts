import { cookies } from "next/headers";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { handler, readJson } from "@/server/http/api";
import { rateLimit } from "@/server/rate-limit";
import { prisma } from "@/server/db";
import { findOrderIdByToken, phoneLast4Matches, phoneProofValue } from "@/server/orders/access";

export const POST = handler(async (req: Request, ctx: { params: Promise<{ token: string }> }) => {
  const { token } = await ctx.params;
  const orderId = await findOrderIdByToken(token);
  if (!orderId) throw new AppError("NOT_FOUND", "Заказ не найден", 404);
  await rateLimit(`verify:${orderId}`, 5, 900);
  const { last4 } = z.object({ last4: z.string() }).parse(await readJson(req));
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { customerPhone: true } });
  if (!phoneLast4Matches(o.customerPhone, last4)) throw new AppError("WRONG_DIGITS", "Цифры не совпадают с номером в заказе", 403);
  const exp = Date.now() + 30 * 60000;
  (await cookies()).set(`ov_${orderId}`, phoneProofValue(orderId, exp), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 1800 });
  return { ok: true };
});
