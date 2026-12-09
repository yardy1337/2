import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireStaffPage, destroySession } from "@/server/auth/session";
import { prisma } from "@/server/db";

export const metadata = { title: { default: "Панель магазина", template: "%s · Панель" }, robots: { index: false } };

async function logout() {
  "use server";
  await destroySession();
  redirect("/admin/login");
}

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const u = await requireStaffPage();
  const unread = await prisma.notification.count({ where: { audience: "STAFF", readAt: null } });
  const nav: [string, string, boolean?][] = [
    ["/admin", "Заказы"],
    ["/admin/flowers", "Наличие цветов"],
    ["/admin/ready", "Готовые букеты"],
    ["/admin/products", "Каталог", true],
    ["/admin/promotions", "Акции", true],
    ["/admin/delivery", "Доставка", true],
    ["/admin/analytics", "Аналитика", true],
    ["/admin/staff", "Сотрудники", true],
    ["/admin/settings", "Настройки", true],
  ];
  return (
    <div className="flex-1 flex flex-col bg-cream">
      <header className="sticky top-0 z-30 bg-white border-b border-linen">
        <div className="mx-auto max-w-7xl px-4 h-14 flex items-center gap-3">
          <Link href="/admin" className="font-semibold" style={{ fontFamily: "var(--font-serif)" }}>Настенька · панель</Link>
          <Link href="/admin/notifications" className="ml-auto relative btn-ghost btn-sm !px-3" aria-label={`Уведомления: ${unread}`}>
            🔔{unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-accent text-white text-xs flex items-center justify-center">{unread}</span>}
          </Link>
          <span className="text-sm muted hidden sm:inline">{u.name}</span>
          <form action={logout}><button className="btn-ghost btn-sm !px-3">Выйти</button></form>
        </div>
        <nav className="mx-auto max-w-7xl px-4 overflow-x-auto">
          <div className="flex gap-1 pb-2 w-max">
            {nav.filter(([, , admin]) => !admin || u.role === "ADMIN").map(([href, label]) => (
              <Link key={href} href={href} className="chip !text-sm !py-2 !px-3 bg-sand hover:bg-linen">{label}</Link>
            ))}
            <Link href="/" className="chip !text-sm !py-2 !px-3 border border-linen" target="_blank">Витрина ↗</Link>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl px-4 py-5 flex flex-col gap-4">{children}</main>
    </div>
  );
}
