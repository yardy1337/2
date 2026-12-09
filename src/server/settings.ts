import "server-only";
import type { Db } from "./db";
import { prisma } from "./db";

export async function getSettings(db: Db = prisma) {
  const s = await db.settings.findUnique({ where: { id: 1 } });
  return s ?? (await db.settings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }));
}
export type ShopSettings = Awaited<ReturnType<typeof getSettings>>;
