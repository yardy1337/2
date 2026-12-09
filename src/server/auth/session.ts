import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { randomToken, sha256 } from "@/lib/tokens";
import { prisma } from "../db";
import type { Role } from "@/generated/prisma/enums";
import { ipFromHeaders } from "@/server/http/api";

const SESSION_HOURS = 12;
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-nsess" : "nsess";

export interface StaffUser {
  id: string;
  login: string;
  name: string;
  role: Role;
}

export async function createSession(userId: string) {
  const token = randomToken(32);
  const h = await headers();
  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3600000),
      ip: ipFromHeaders(h),
      userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    },
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

export async function getStaff(): Promise<StaffUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!s || s.expiresAt < new Date() || s.user.status !== "ACTIVE") return null;
  // Скользящее продление
  if (s.expiresAt.getTime() - Date.now() < (SESSION_HOURS / 2) * 3600000) {
    await prisma.session.update({ where: { id: s.id }, data: { expiresAt: new Date(Date.now() + SESSION_HOURS * 3600000) } });
  }
  return { id: s.user.id, login: s.user.login, name: s.user.name, role: s.user.role };
}

/** Для страниц админки: без сессии — на вход. */
export async function requireStaffPage(role: Role = "SELLER"): Promise<StaffUser> {
  const u = await getStaff();
  if (!u) redirect("/admin/login");
  if (role === "ADMIN" && u.role !== "ADMIN") redirect("/admin?denied=1");
  return u;
}

/** Для серверных действий и API: без прав — исключение (проверка на сервере, ТЗ §17 п.3). */
export async function requireStaff(role: Role = "SELLER"): Promise<StaffUser> {
  const u = await getStaff();
  if (!u) throw new AppError("UNAUTHORIZED", "Войдите в панель магазина", 401);
  if (role === "ADMIN" && u.role !== "ADMIN") throw new AppError("FORBIDDEN", "Недостаточно прав — нужна роль администратора", 403);
  return u;
}
