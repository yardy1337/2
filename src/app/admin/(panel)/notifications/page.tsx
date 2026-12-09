import Link from "next/link";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/auth/session";
import { act } from "@/server/http/action";
import { formatDateTimeRu } from "@/lib/time";
import { Flash, type SP } from "@/components/admin/flash";
import { telegramLinkCode } from "@/server/notifications/telegram";
import { requireStaffPage } from "@/server/auth/session";

export const metadata = { title: "Уведомления" };

async function markAll() {
  "use server";
  await act("/admin/notifications", async () => {
    await requireStaff();
    await prisma.notification.updateMany({ where: { audience: "STAFF", readAt: null }, data: { readAt: new Date() } });
    return "Все отмечены прочитанными";
  });
}

export default async function Notifications({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireStaffPage();
  const list = await prisma.notification.findMany({ where: { audience: "STAFF" }, orderBy: { createdAt: "desc" }, take: 100 });
  const link = await prisma.staffTelegramLink.findUnique({ where: { userId: u.id } });
  return (
    <>
      <Flash sp={sp} />
      <div className="flex items-center gap-2"><h1 className="h1 mr-auto">Уведомления</h1><form action={markAll}><button className="btn-secondary btn-sm">Прочитать все</button></form></div>
      <ul className="card divide-y divide-linen">
        {list.length === 0 && <li className="p-4 muted">Пока ничего</li>}
        {list.map((n) => (
          <li key={n.id} className={`p-3 flex gap-3 ${n.readAt ? "opacity-60" : ""}`}>
            <span className="text-sm muted tabular-nums shrink-0">{formatDateTimeRu(n.createdAt)}</span>
            {n.orderId ? <Link href={`/admin/orders/${n.orderId}`} className="underline">{n.title}</Link> : <span>{n.title}</span>}
          </li>
        ))}
      </ul>
      <section className="card p-4 text-sm flex flex-col gap-1">
        <h2 className="h2">Telegram</h2>
        {!process.env.TELEGRAM_BOT_TOKEN ? (
          <p className="muted">Бот не подключён (TELEGRAM_BOT_TOKEN — требует заполнения). Уведомления всегда доступны здесь.</p>
        ) : link ? (
          <p>Уведомления приходят в ваш Telegram.</p>
        ) : (
          <p>Чтобы получать уведомления, отправьте боту сообщение: <code className="bg-sand px-1 rounded">/start {telegramLinkCode(u.id)}</code></p>
        )}
      </section>
    </>
  );
}
