import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/server/db";
import { findOrderIdByToken, verifyPhoneProof } from "@/server/orders/access";
import { FULFILLMENT_LABEL_CUSTOMER, PAYMENT_LABEL } from "@/server/orders/status";
import { formatOrderNumber, type ItemSnapshot } from "@/server/orders/common";
import { getSettings } from "@/server/settings";
import { formatRub } from "@/lib/money";
import { formatDateRu, formatDateTimeRu, dateOnlyToString } from "@/lib/time";
import { formatPhone, maskPhone, maskText } from "@/lib/phone";
import { Badge, Notice } from "@/components/ui";
import { CancelButton, PayButton, PaymentPoller, ProposalButtons, SaveOrderLocally, VerifyPhone } from "@/components/shop/order-actions";

export const metadata = { title: "Заказ", robots: { index: false } };

const STEPS = ["PENDING_APPROVAL", "AWAITING_PAYMENT", "CONFIRMED", "ASSEMBLING", "READY", "DONE"] as const;

export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = await findOrderIdByToken(token);
  if (!id) notFound();
  const [o, s] = await Promise.all([
    prisma.order.findUniqueOrThrow({
      where: { id },
      include: {
        items: true,
        deliverySlot: true,
        proposals: { where: { status: "PENDING" }, take: 1 },
        notifications: { where: { audience: "CUSTOMER" }, orderBy: { createdAt: "desc" }, take: 20 },
        payments: { where: { status: "PENDING" }, take: 1 },
        photos: true,
        customRequest: true,
      },
    }),
    getSettings(),
  ]);
  const full = verifyPhoneProof(o.id, (await cookies()).get(`ov_${o.id}`)?.value);
  const no = formatOrderNumber(o.number);
  const paid = ["SUCCEEDED", "REFUND_PENDING", "PARTIALLY_REFUNDED"].includes(o.paymentStatus);
  const proposal = o.proposals[0];
  const tone = o.fulfillmentStatus === "CANCELLED" ? "gray" : o.fulfillmentStatus === "AWAITING_PAYMENT" || o.fulfillmentStatus === "CHANGES_PROPOSED" ? "accent" : o.fulfillmentStatus === "ISSUE" ? "amber" : "green";
  const finished = ["DELIVERED", "PICKED_UP", "CANCELLED"].includes(o.fulfillmentStatus);
  const stepIdx = o.fulfillmentStatus === "CHANGES_PROPOSED" ? 0 : ["DELIVERED", "PICKED_UP", "OUT_FOR_DELIVERY"].includes(o.fulfillmentStatus) ? 5 : STEPS.indexOf(o.fulfillmentStatus as (typeof STEPS)[number]);
  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-5">
      <SaveOrderLocally token={token} number={no} />
      <PaymentPoller token={token} active={o.paymentStatus === "PENDING"} />
      <div>
        <p className="muted text-sm">Заказ {no} · {formatDateTimeRu(o.createdAt)}</p>
        <h1 className="h1 mt-1">{FULFILLMENT_LABEL_CUSTOMER[o.fulfillmentStatus]}</h1>
        <div className="flex gap-2 mt-2 flex-wrap">
          <Badge tone={tone}>{FULFILLMENT_LABEL_CUSTOMER[o.fulfillmentStatus]}</Badge>
          {o.paymentStatus !== "NOT_REQUIRED_YET" && <Badge tone={paid ? "green" : o.paymentStatus === "FAILED" || o.paymentStatus === "EXPIRED" ? "red" : "gray"}>{PAYMENT_LABEL[o.paymentStatus]}</Badge>}
        </div>
      </div>

      {o.fulfillmentStatus !== "CANCELLED" && stepIdx >= 0 && (
        <ol className="grid grid-cols-6 gap-1" aria-label="Ход выполнения">
          {STEPS.map((st, i) => <li key={st} className={`h-1.5 rounded-full ${i <= stepIdx ? "bg-accent" : "bg-linen"}`} />)}
        </ol>
      )}

      <Notice>Сохраните ссылку на эту страницу — по ней можно следить за заказом. Она также сохранена в разделе <Link href="/orders" className="underline">«Мои заказы»</Link> на этом устройстве.</Notice>

      {o.fulfillmentStatus === "PENDING_APPROVAL" && (
        <Notice tone="amber">
          {o.kind === "CUSTOM" ? "Флорист изучает пожелания и предложит состав, цену и срок." : "Флорист проверяет наличие цветов. Деньги пока не списываются — после подтверждения здесь появится кнопка оплаты."}
          {o.items.some((i) => (i.snapshot as unknown as ItemSnapshot).tracksStock) && " Наличие готовых букетов тоже будет проверено."}
        </Notice>
      )}
      {o.paymentStatus === "PENDING" && o.fulfillmentStatus === "AWAITING_PAYMENT" && (
        <Notice>Проверяем оплату… Если вы уже оплатили, статус обновится автоматически в течение минуты.</Notice>
      )}

      {proposal && o.fulfillmentStatus === "CHANGES_PROPOSED" && (
        <section className="card p-4 flex flex-col gap-3 border-accent/50">
          <h2 className="h2">Магазин предлагает изменения</h2>
          {proposal.message && <p className="text-sm">{proposal.message}</p>}
          <ProposalList data={proposal.proposedItems} />
          <p className="font-semibold flex justify-between">Новая цена <span className="tabular-nums">{formatRub(proposal.proposedTotalKop)}</span></p>
          {proposal.proposedReadyAt && <p className="text-sm muted">Будет готов: {formatDateTimeRu(proposal.proposedReadyAt)}</p>}
          <p className="text-xs muted">Без вашего согласия изменённый букет не будет собран и оплачен.</p>
          <ProposalButtons token={token} proposalId={proposal.id} />
        </section>
      )}

      {o.fulfillmentStatus === "AWAITING_PAYMENT" && o.paymentStatus !== "PENDING" && (
        <section className="card p-4 flex flex-col gap-3">
          {(o.paymentStatus === "FAILED" || o.paymentStatus === "EXPIRED") && <Notice tone="red">Оплата не прошла{o.paymentStatus === "EXPIRED" ? " — время оплаты истекло" : ""}. Можно попробовать ещё раз.</Notice>}
          <PayButton token={token} label={`Оплатить ${formatRub(o.totalKop)}`} />
          {o.readyAt && <p className="text-sm muted">Будет готов: {formatDateTimeRu(o.readyAt)}</p>}
        </section>
      )}
      {o.fulfillmentStatus === "AWAITING_PAYMENT" && o.paymentStatus === "PENDING" && o.payments[0]?.confirmationUrl && (
        <a href={o.payments[0].confirmationUrl} className="btn-secondary">Вернуться к странице оплаты</a>
      )}

      {o.photos.length > 0 && (
        <section className="card p-4">
          <h2 className="h2 mb-3">Фото вашего букета</h2>
          <div className="grid grid-cols-2 gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {o.photos.map((p) => <img key={p.id} src={`/files/${p.storageKey}`} alt="Готовый букет" className="rounded-xl aspect-square object-cover" />)}
          </div>
        </section>
      )}

      <section className="card p-4 flex flex-col gap-2">
        <h2 className="h2">Состав заказа</h2>
        <ul className="flex flex-col gap-2 text-sm">
          {o.items.map((i) => {
            const sn = i.snapshot as unknown as ItemSnapshot;
            return (
              <li key={i.id} className="flex justify-between gap-3">
                <span>
                  {sn.name} × {i.quantity}
                  {sn.selectedColors?.length ? <span className="block text-xs muted">{sn.selectedColors.join(", ")}</span> : null}
                  {sn.composition ? <span className="block text-xs muted">{sn.composition}</span> : null}
                </span>
                <span className="tabular-nums shrink-0">{i.isPriceFinal || o.isPriceFinal ? formatRub(i.lineTotalKop) : o.kind === "CUSTOM" ? "после согласования" : formatRub(i.lineTotalKop)}</span>
              </li>
            );
          })}
        </ul>
        <dl className="text-sm flex flex-col gap-1 pt-2 border-t border-linen">
          {o.discountKop > 0 && <div className="flex justify-between text-sage"><dt>Скидка</dt><dd>−{formatRub(o.discountKop)}</dd></div>}
          <div className="flex justify-between"><dt className="muted">{o.deliveryMethod === "DELIVERY" ? "Доставка" : "Самовывоз"}</dt><dd>{formatRub(o.deliveryPriceKop)}</dd></div>
          <div className="flex justify-between font-semibold text-base"><dt>{o.kind === "CUSTOM" && !o.isPriceFinal ? "Цена" : o.isPriceFinal ? "Итого" : "Предварительно"}</dt><dd className="tabular-nums">{o.kind === "CUSTOM" && !o.isPriceFinal ? "после согласования" : formatRub(o.totalKop)}</dd></div>
        </dl>
        {o.customRequest && <p className="text-sm muted">Бюджет: {formatRub(o.customRequest.budgetKop)}{o.customRequest.occasion ? ` · повод: ${o.customRequest.occasion}` : ""}</p>}
      </section>

      <section className="card p-4 flex flex-col gap-2 text-sm">
        <h2 className="h2">Получение</h2>
        <p>{o.deliveryMethod === "DELIVERY" ? "Доставка" : `Самовывоз: ${s.address}`}, {formatDateRu(dateOnlyToString(o.deliveryDate))}{o.deliverySlot ? `, ${o.deliverySlot.startTime}–${o.deliverySlot.endTime}` : ""}</p>
        <p>Заказчик: {full ? `${o.customerName}, ${formatPhone(o.customerPhone)}` : `${o.customerName.slice(0, 1)}…, ${maskPhone(o.customerPhone)}`}</p>
        {o.deliveryAddress && <p>Адрес: {full ? o.deliveryAddress : maskText(o.deliveryAddress)}</p>}
        {o.recipientName && <p>Получатель: {full ? `${o.recipientName}${o.recipientPhone ? ", " + formatPhone(o.recipientPhone) : ""}` : o.recipientName.slice(0, 1) + "…"}</p>}
        {o.cardText && full && <p>Открытка: «{o.cardText}»</p>}
        {!full && <div className="pt-2"><p className="text-xs muted mb-2">Контакты и адрес скрыты. Чтобы увидеть, введите последние 4 цифры телефона заказчика.</p><VerifyPhone token={token} /></div>}
      </section>

      {o.notifications.length > 0 && (
        <section className="card p-4">
          <h2 className="h2 mb-2">События</h2>
          <ul className="text-sm flex flex-col gap-1.5">
            {o.notifications.map((n) => <li key={n.id} className="flex gap-3"><span className="muted shrink-0 tabular-nums">{formatDateTimeRu(n.createdAt)}</span><span>{n.title}</span></li>)}
          </ul>
        </section>
      )}

      {o.cancelRequestedAt && <Notice tone="amber">Запрос на отмену отправлен. Магазин свяжется с вами.</Notice>}
      {!finished && !o.cancelRequestedAt && o.fulfillmentStatus !== "OUT_FOR_DELIVERY" && <CancelButton token={token} paid={paid} />}
      {s.phone && <a href={`tel:${s.phone}`} className="btn-secondary">Связаться с магазином: {s.phone}</a>}
    </div>
  );
}

function ProposalList({ data }: { data: unknown }) {
  const d = data as { items: { name: string; composition: string; quantity: number; unitPriceKop: number }[]; discountKop: number; deliveryPriceKop: number };
  return (
    <ul className="text-sm flex flex-col gap-1.5">
      {d.items.map((i, k) => (
        <li key={k} className="flex justify-between gap-3">
          <span>{i.name} × {i.quantity}{i.composition ? <span className="block text-xs muted">{i.composition}</span> : null}</span>
          <span className="tabular-nums shrink-0">{formatRub(i.unitPriceKop * i.quantity)}</span>
        </li>
      ))}
      {d.discountKop > 0 && <li className="flex justify-between text-sage"><span>Скидка</span><span>−{formatRub(d.discountKop)}</span></li>}
      {d.deliveryPriceKop > 0 && <li className="flex justify-between"><span>Доставка</span><span>{formatRub(d.deliveryPriceKop)}</span></li>}
    </ul>
  );
}
