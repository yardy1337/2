import { handler, readJson, clientIp } from "@/server/http/api";
import { checkoutSchema } from "@/lib/validation";
import { createOrder } from "@/server/orders/create";
import { rateLimit } from "@/server/rate-limit";

export const POST = handler(async (req: Request) => {
  await rateLimit(`order:${clientIp(req)}`, 10, 600);
  const input = checkoutSchema.parse(await readJson(req));
  return createOrder(input);
});
