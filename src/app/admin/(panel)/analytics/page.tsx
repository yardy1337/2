import { prisma } from "@/server/db";
import { requireStaffPage } from "@/server/auth/session";
import { formatRub } from "@/lib/money";
import { addDays, shopDate, shopDateTimeToUtc, formatDateRu } from "@/lib/time";
import { one, type SP } from "@/components/admin/flash";

export const metadata = { title: "Аналитика" };

export default async function Analytics({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("ADMIN");
  const sp = await searchParams;
  const today = shopDate();
  const from = one(sp.from) ?? addDays(today, -29);
  const to = one(sp.to) ?? today;
  const a = shopDateTimeToUtc(from, "00:00");
  const b = shopDateTimeToUtc(addDays(to, 1), "00:00");

  const [ordersCount, paid, refunds, cancelled, byDay, byCat, promo] = await Promise.all([
    prisma.order.count({ where: { createdAt: { gte: a, lt: b } } }),
    prisma.payment.aggregate({ where: { status: "SUCCEEDED", paidAt: { gte: a, lt: b } }, _sum: { amountKop: true }, _count: true }),
    prisma.refund.aggregate({ where: { status: "SUCCEEDED", completedAt: { gte: a, lt: b } }, _sum: { amountKop: true }, _count: true }),
    prisma.order.count({ where: { fulfillmentStatus: "CANCELLED", updatedAt: { gte: a, lt: b } } }),
    prisma.$queryRaw<{ day: string; sum: bigint }[]>`
      SELECT to_char(("paidAt" AT TIME ZONE 'Asia/Tomsk')::date, 'YYYY-MM-DD') AS day, SUM("amountKop")::bigint AS sum
      FROM "Payment" WHERE status = 'SUCCEEDED' AND "paidAt" >= ${a} AND "paidAt" < ${b} GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ name: string; sum: bigint; qty: bigint }[]>`
      SELECT COALESCE(c.name, 'Без категории / индивидуальные') AS name, SUM(oi."lineTotalKop")::bigint AS sum, SUM(oi.quantity)::bigint AS qty
      FROM "OrderItem" oi
      JOIN "Order" o ON o.id = oi."orderId"
      JOIN "Payment" p ON p."orderId" = o.id AND p.status = 'SUCCEEDED' AND p."paidAt" >= ${a} AND p."paidAt" < ${b}
      LEFT JOIN LATERAL (SELECT cc.name FROM "ProductCategory" pc JOIN "CatalogCategory" cc ON cc.id = pc."categoryId" WHERE pc."productId" = oi."productId" ORDER BY cc."sortOrder" LIMIT 1) c ON true
      GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ code: string; uses: bigint }[]>`
      SELECT pc.code, COUNT(*)::bigint AS uses FROM "PromoRedemption" r JOIN "PromoCode" pc ON pc.id = r."promoCodeId"
      WHERE r."isActive" AND r."createdAt" >= ${a} AND r."createdAt" < ${b} GROUP BY 1 ORDER BY 2 DESC`,
  ]);
  const paidSum = paid._sum.amountKop ?? 0;
  const refundSum = refunds._sum.amountKop ?? 0;
  const avg = paid._count ? Math.floor(paidSum / paid._count) : 0;
  const maxDay = Math.max(1, ...byDay.map((d) => Number(d.sum)));
  const tiles: [string, string][] = [
    ["Заказов создано", String(ordersCount)],
    ["Подтверждённые оплаты", formatRub(paidSum)],
    ["Возвраты", `${formatRub(refundSum)} (${refunds._count})`],
    ["Выручка за вычетом возвратов", formatRub(paidSum - refundSum)],
    ["Средний чек", formatRub(avg)],
    ["Оплаченных заказов", String(paid._count)],
    ["Отмен", String(cancelled)],
  ];
  return (
    <>
      <div className="flex flex-wrap gap-2 items-end">
        <h1 className="h1 mr-auto">Аналитика</h1>
        <form className="flex gap-2 items-end">
          <label><span className="label">С</span><input type="date" name="from" defaultValue={from} className="field !min-h-10" /></label>
          <label><span className="label">По</span><input type="date" name="to" defaultValue={to} className="field !min-h-10" /></label>
          <button className="btn-secondary btn-sm">Показать</button>
        </form>
      </div>
      <p className="text-sm muted">Выручка — только подтверждённые платёжным сервисом оплаты. Неоплаченные заявки не учитываются. Это не прибыль: себестоимость не учитывается.</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {tiles.map(([k, v]) => <div key={k} className="card p-3"><p className="text-xl font-semibold tabular-nums">{v}</p><p className="text-xs muted">{k}</p></div>)}
      </div>
      <section className="card p-4">
        <h2 className="h2 mb-3">Оплаты по дням</h2>
        {byDay.length === 0 ? <p className="muted text-sm">Нет оплат за период</p> : (
          <ul className="flex flex-col gap-1 text-sm">
            {byDay.map((d) => (
              <li key={d.day} className="grid grid-cols-[110px_1fr_110px] gap-2 items-center">
                <span className="muted">{formatDateRu(d.day)}</span>
                <span className="h-3 rounded-full bg-accent/70" style={{ width: `${(Number(d.sum) / maxDay) * 100}%` }} />
                <span className="text-right tabular-nums">{formatRub(Number(d.sum))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-4">
          <h2 className="h2 mb-3">Продажи по категориям</h2>
          <table className="w-full text-sm"><tbody>
            {byCat.map((c) => <tr key={c.name} className="border-b border-linen"><td className="py-1.5">{c.name}</td><td className="text-right muted">{String(c.qty)} шт.</td><td className="text-right tabular-nums">{formatRub(Number(c.sum))}</td></tr>)}
          </tbody></table>
          {byCat.length === 0 && <p className="muted text-sm">Нет данных</p>}
        </section>
        <section className="card p-4">
          <h2 className="h2 mb-3">Использование промокодов</h2>
          {promo.length === 0 ? <p className="muted text-sm">Не использовались</p> : (
            <ul className="text-sm">{promo.map((p) => <li key={p.code} className="flex justify-between border-b border-linen py-1.5"><span className="font-mono">{p.code}</span><span>{String(p.uses)}</span></li>)}</ul>
          )}
        </section>
      </div>
    </>
  );
}
