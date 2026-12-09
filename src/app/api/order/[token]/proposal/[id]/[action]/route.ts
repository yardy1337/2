import { z } from "zod";
import { AppError } from "@/lib/errors";
import { handler, readJson } from "@/server/http/api";
import { findOrderIdByToken } from "@/server/orders/access";
import { acceptProposal, declineProposal } from "@/server/orders/approval";

export const POST = handler(async (req: Request, ctx: { params: Promise<{ token: string; id: string; action: string }> }) => {
  const { token, id, action } = await ctx.params;
  const orderId = await findOrderIdByToken(token);
  if (!orderId) throw new AppError("NOT_FOUND", "Заказ не найден", 404);
  if (action === "accept") await acceptProposal(orderId, id);
  else if (action === "decline") {
    const { comment } = z.object({ comment: z.string().trim().max(500).default("") }).parse(await readJson(req));
    await declineProposal(orderId, id, comment);
  } else throw new AppError("NOT_FOUND", "Неизвестное действие", 404);
  return { ok: true };
});
