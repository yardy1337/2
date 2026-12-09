import { handler, readJson, clientIp } from "@/server/http/api";
import { cartSchema } from "@/lib/validation";
import { quoteCart } from "@/server/cart/quote";
import { rateLimit } from "@/server/rate-limit";

export const POST = handler(async (req: Request) => {
  await rateLimit(`quote:${clientIp(req)}`, 120, 60);
  const input = cartSchema.parse(await readJson(req));
  return quoteCart(input);
});
