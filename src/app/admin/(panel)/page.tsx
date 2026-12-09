import Link from "next/link";
import { prisma } from "@/server/db";
import { FULFILLMENT_LABEL_STAFF, PAYMENT_LABEL } from "@/server/orders/status";
import { formatOrderNumber } from "@/server/orders/common";
import { formatRub } from "@/lib/money";
import { dateOnly, dateOnlyToString, formatDateRu, shopDate } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { Flash, one, type SP } from "@/components/admin/flash";
import { Badge } from "@/components/ui";
import type { Prisma } from "@/generated/prisma/client";

const GROUPS: { key: string; label: string; where: Prisma.OrderWhereInput }[] = [
  { key: "approval", label: "Ждут подтверждения", where: { fulfillmentStatus: "PENDING_APPROVAL" } },
  { key: "changes", label: "Ждём ответа покупателя", where: { fulfillmentStatus: "CHANGES_PROPOSED" } },
  { key: "payment", label: "Ждут оплаты", where: { fulfillmentStatus: "AWAITING_PAYMENT" } },
  { key: "work", label: "Оплачены / в сборке", where: { fulfillmentStatus: { in: ["CONFIRMED", "ASSEMBLING"] } } },
  { key: "ready", label: "Готовы", where: { fulfillmentStatus: "READY" } },
  { key: "delivery", label: "В доставке", where: { fulfillmentStatus: "OUT_FOR_DELIVERY" } },
  { key: "issue", label: "Проблемные и запросы отмены", where: { OR: [{ fulfillmentStatus: "ISSUE" }, { cancelRequestedAt: { not: null } }, { paymentStatus: "REFUND_PENDING" }] } },
  { key: "done", label: "Завершённые", where: { fulfillmentStatus: { in: ["DELIVERED", "PICKED_UP", "CANCELLED"] } } },
];

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const g = one(sp.g) ?? "active";
  const day = one(sp.day);
  const counts = await Promise.all(GROUPS.map((x) => prisma.order.count({ where: x.where })));
  const group = GROUPS.find((x) => x.key === g);
  const where: Prisma.OrderWhereInput = group ? { ...group.where } : { fulfillmentStatus: { notIn: ["DELIVERED", "PICKED_UP", "CANCELLED"] } };
  if (day) where.deliveryDate = dateOnly(day);
  const orders = await prisma.order.findMany({
    where,
    include: { items: true, deliverySlot: true },
    orderBy: [{ deliveryDate: "asc" }, { createdAt: "asc" }],
    take: 200,
  });
  const today = shopDate();
  return (
    <>
      <Flash sp={sp} />
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {GROUPS.map((x, i) => (
          <Link key={x.key} href={`/admin?g=${x.key}`} className={`card p-3 ${g === x.key ? "border-ink" : ""} ${x.key === "issue" && counts[i] ? "border-danger/50" : ""}`}>
            <p className="text-2xl font-semibold tabular-nums">{counts[i]}</p>
            <p className="text-xs muted leading-tight">{x.label}</p>
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <h1 className="h2 mr-auto">{group?.label ?? "Все активные заказы"}{day ? ` · ${formatDateRu(day)}` : ""}</h1>
        <Link href={`/admin?g=${g}&day=${today}`} className="btn-secondary btn-sm">На сегодня</Link>
        <Link href="/admin" className="btn-ghost btn-sm">Все активные</Link>
      </div>
      {orders.length === 0 ? (
        <p className="muted card p-6 text-center">Заказов нет.</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/orders/${o.id}`} className="card p-4 flex flex-col gap-2 hover:border-accent/50">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{formatOrderNumber(o.number)}</span>
                  <span className="font-semibold tabular-nums">{o.kind === "CUSTOM" && !o.isPriceFinal ? "цена не согласована" : formatRub(o.totalKop)}</span>
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  <Badge tone={o.fulfillmentStatus === "ISSUE" ? "red" : o.fulfillmentStatus === "PENDING_APPROVAL" ? "amber" : "gray"}>{FULFILLMENT_LABEL_STAFF[o.fulfillmentStatus]}</Badge>
                  <Badge tone={o.paymentStatus === "SUCCEEDED" ? "green" : "gray"}>{PAYMENT_LABEL[o.paymentStatus]}</Badge>
                  {o.kind === "CUSTOM" && <Badge tone="accent">Индивидуальный</Badge>}
                  {o.cancelRequestedAt && <Badge tone="red">Просит отмену</Badge>}
                </div>
                <p className="text-sm">{o.items.map((i) => `${(i.snapshot as { name: string }).name} × ${i.quantity}`).join(", ")}</p>
                <p className="text-sm muted">
                  {o.deliveryMethod === "DELIVERY" ? "🚚 Доставка" : "🏪 Самовывоз"} · {formatDateRu(dateOnlyToString(o.deliveryDate))}
                  {o.deliverySlot ? `, ${o.deliverySlot.startTime}–${o.deliverySlot.endTime}` : ""} · {o.customerName}, {formatPhone(o.customerPhone)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
