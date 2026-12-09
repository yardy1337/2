import "server-only";
import { AppError } from "@/lib/errors";
import { prisma } from "./db";

/**
 * Ограничение частоты (фиксированное окно) в Postgres — без отдельного Redis.
 * Бросает AppError 429 при превышении.
 */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  if (process.env.DISABLE_RATE_LIMIT === "true") return;
  const now = Date.now();
  const windowStart = new Date(Math.floor(now / (windowSec * 1000)) * windowSec * 1000);
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitBucket" ("key", "windowStart", "count") VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
    RETURNING "count"`;
  if (Math.random() < 0.01) {
    await prisma.rateLimitBucket.deleteMany({ where: { windowStart: { lt: new Date(now - 24 * 3600 * 1000) } } });
  }
  if (rows[0].count > limit) throw new AppError("RATE_LIMIT", "Слишком много попыток. Подождите немного и попробуйте снова.", 429);
}
