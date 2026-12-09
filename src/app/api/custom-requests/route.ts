import { AppError } from "@/lib/errors";
import { customRequestSchema } from "@/lib/validation";
import { handler, clientIp } from "@/server/http/api";
import { rateLimit } from "@/server/rate-limit";
import { createCustomRequest } from "@/server/orders/create";
import { saveImage } from "@/server/storage";

export const POST = handler(async (req: Request) => {
  await rateLimit(`custom:${clientIp(req)}`, 5, 600);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 32 * 1024 * 1024) throw new AppError("TOO_LARGE", "Слишком большие файлы — до 3 фото по 10 МБ", 413);
  const form = await req.formData();
  const raw = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  const input = customRequestSchema.parse({ ...raw, consentPd: raw.consentPd === "true" });
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > 3) throw new AppError("TOO_MANY", "Можно приложить не больше трёх фото");
  const keys: string[] = [];
  for (const f of files) keys.push((await saveImage(f, "private", "refs")).key);
  return createCustomRequest(input, keys);
});
