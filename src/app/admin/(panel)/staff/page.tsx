import { prisma } from "@/server/db";
import { requireStaff, requireStaffPage } from "@/server/auth/session";
import { act, str } from "@/server/http/action";
import { audit } from "@/server/audit";
import { hashPassword, passwordProblem } from "@/server/auth/password";
import { AppError } from "@/lib/errors";
import { formatDateTimeRu } from "@/lib/time";
import { Flash, type SP } from "@/components/admin/flash";
import { Badge } from "@/components/ui";

export const metadata = { title: "Сотрудники" };
const B = "/admin/staff";

async function createUser(fd: FormData) {
  "use server";
  await act(B, async () => {
    const me = await requireStaff("ADMIN");
    const login = str(fd, "login").toLowerCase();
    const pw = String(fd.get("password") ?? "");
    if (!/^[a-z0-9._-]{3,30}$/.test(login)) throw new AppError("BAD_LOGIN", "Логин: латиница, цифры, точка, дефис (3–30)");
    const prob = passwordProblem(pw);
    if (prob) throw new AppError("WEAK", prob);
    const role = str(fd, "role") === "ADMIN" ? "ADMIN" : "SELLER";
    try {
      const u = await prisma.user.create({ data: { login, name: str(fd, "name") || login, role, passwordHash: await hashPassword(pw) } });
      await audit(prisma, { actorUserId: me.id, action: "staff.create", entityType: "User", entityId: u.id, diff: { role } });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new AppError("TAKEN", "Такой логин уже есть");
      throw e;
    }
    return "Сотрудник добавлен";
  });
}

async function setStatus(id: string, active: boolean) {
  "use server";
  await act(B, async () => {
    const me = await requireStaff("ADMIN");
    if (id === me.id) throw new AppError("SELF", "Нельзя отключить самого себя");
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { status: active ? "ACTIVE" : "DISABLED" } }),
      prisma.session.deleteMany({ where: { userId: id } }),
    ]);
    await audit(prisma, { actorUserId: me.id, action: "staff.status", entityType: "User", entityId: id, diff: { active } });
    return active ? "Доступ включён" : "Доступ отключён, сессии завершены";
  });
}

async function resetPassword(id: string, fd: FormData) {
  "use server";
  await act(B, async () => {
    const me = await requireStaff("ADMIN");
    const pw = String(fd.get("password") ?? "");
    const prob = passwordProblem(pw);
    if (prob) throw new AppError("WEAK", prob);
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(pw) } }),
      prisma.session.deleteMany({ where: { userId: id } }),
    ]);
    await audit(prisma, { actorUserId: me.id, action: "staff.password", entityType: "User", entityId: id });
    return "Пароль изменён";
  });
}

export default async function Staff({ searchParams }: { searchParams: SP }) {
  const me = await requireStaffPage("ADMIN");
  const sp = await searchParams;
  const [users, log] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: "asc" }, include: { telegramLink: true } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { actor: true } }),
  ]);
  return (
    <>
      <Flash sp={sp} />
      <h1 className="h1">Сотрудники</h1>
      <ul className="grid gap-2 md:grid-cols-2">
        {users.map((u) => (
          <li key={u.id} className="card p-4 flex flex-col gap-2">
            <div className="flex gap-2 items-center flex-wrap">
              <b>{u.name}</b><span className="muted">@{u.login}</span>
              <Badge tone={u.role === "ADMIN" ? "accent" : "gray"}>{u.role === "ADMIN" ? "Владелец/админ" : "Продавец"}</Badge>
              {u.status === "DISABLED" && <Badge tone="red">отключён</Badge>}
              {u.telegramLink && <Badge tone="green">Telegram</Badge>}
            </div>
            <p className="text-xs muted">Последний вход: {u.lastLoginAt ? formatDateTimeRu(u.lastLoginAt) : "—"}</p>
            <div className="flex gap-2 flex-wrap">
              {u.id !== me.id && <form action={setStatus.bind(null, u.id, u.status !== "ACTIVE")}><button className="btn-secondary btn-sm">{u.status === "ACTIVE" ? "Отключить" : "Включить"}</button></form>}
              <form action={resetPassword.bind(null, u.id)} className="flex gap-1"><input name="password" type="password" autoComplete="new-password" className="field !min-h-10" placeholder="Новый пароль" /><button className="btn-secondary btn-sm">Сменить</button></form>
            </div>
          </li>
        ))}
      </ul>
      <form action={createUser} className="card p-4 grid gap-2 sm:grid-cols-5 items-end">
        <h2 className="h2 sm:col-span-5">Новый сотрудник</h2>
        <label><span className="label">Имя</span><input name="name" className="field" /></label>
        <label><span className="label">Логин</span><input name="login" className="field" autoComplete="off" /></label>
        <label><span className="label">Пароль (от 10 символов)</span><input name="password" type="password" autoComplete="new-password" className="field" /></label>
        <label><span className="label">Роль</span><select name="role" className="field"><option value="SELLER">Продавец / флорист</option><option value="ADMIN">Администратор</option></select></label>
        <button className="btn-primary">Добавить</button>
      </form>
      <section className="card p-4">
        <h2 className="h2 mb-2">Журнал действий</h2>
        <ul className="text-sm flex flex-col gap-1">
          {log.map((l) => <li key={l.id} className="flex gap-3"><span className="muted tabular-nums shrink-0">{formatDateTimeRu(l.createdAt)}</span><span>{l.actor?.name ?? "система"} · {l.action} · {l.entityType}</span></li>)}
        </ul>
      </section>
    </>
  );
}
