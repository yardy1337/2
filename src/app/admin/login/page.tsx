import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { connection } from "next/server";
import { prisma } from "@/server/db";
import { verifyPassword, hashPassword } from "@/server/auth/password";
import { createSession, getStaff } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";
import { act, str } from "@/server/http/action";
import { AppError } from "@/lib/errors";
import { Flash, type SP } from "@/components/admin/flash";
import { ipFromHeaders } from "@/server/http/api";

export const metadata = { title: "Вход для сотрудников", robots: { index: false } };

let dummyHash: Promise<string> | null = null;

async function login(fd: FormData) {
  "use server";
  await act("/admin/login", async () => {
    const loginV = str(fd, "login").toLowerCase();
    const pw = String(fd.get("password") ?? "");
    const ip = ipFromHeaders(await headers());
    await rateLimit(`login:${ip}`, 20, 900);
    await rateLimit(`login:${ip}:${loginV}`, 5, 900);
    const u = await prisma.user.findUnique({ where: { login: loginV } });
    // Проверяем хеш даже для несуществующего логина — одинаковое время ответа
    dummyHash ??= hashPassword("timing-equalizer-password");
    const ok = await verifyPassword(u?.passwordHash ?? (await dummyHash), pw);
    if (!u || !ok || u.status !== "ACTIVE") throw new AppError("BAD_LOGIN", "Неверный логин или пароль");
    await prisma.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
    await createSession(u.id);
  });
}

export default async function Login({ searchParams }: { searchParams: SP }) {
  await connection();
  const sp = await searchParams;
  if (typeof sp.ok === "string" && (await getStaff())) redirect("/admin");
  if (await getStaff()) redirect("/admin");
  return (
    <main className="flex-1 flex items-center justify-center p-4">
      <form action={login} className="card p-6 w-full max-w-sm flex flex-col gap-4">
        <div>
          <p className="h1">Настенька</p>
          <p className="muted text-sm">Панель магазина</p>
        </div>
        <Flash sp={{ err: sp.err }} />
        <label><span className="label">Логин</span><input className="field" name="login" autoComplete="username" required /></label>
        <label><span className="label">Пароль</span><input className="field" name="password" type="password" autoComplete="current-password" required /></label>
        <button className="btn-primary">Войти</button>
      </form>
    </main>
  );
}
