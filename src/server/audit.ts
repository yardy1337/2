import "server-only";
import type { Db } from "./db";
import { Prisma } from "@/generated/prisma/client";

export async function audit(
  db: Db,
  e: { actorUserId?: string | null; action: string; entityType: string; entityId: string; diff?: unknown; ip?: string | null },
) {
  await db.auditLog.create({
    data: {
      actorUserId: e.actorUserId ?? null,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      diff: e.diff === undefined ? Prisma.JsonNull : (e.diff as Prisma.InputJsonValue),
      ip: e.ip ?? null,
    },
  });
}
