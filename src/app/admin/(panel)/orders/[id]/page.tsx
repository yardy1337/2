import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/server/db";
import { requireStaffPage } from "@/server/auth/session";
import { FULFILLMENT_LABEL_STAFF, PAYMENT_LABEL, staffNextStatuses } from "@/server/orders/status";
import { formatOrderNumber, type ItemSnapshot } from "@/server/orders/common";
import { signPrivateKey } from "@/server/storage";
import { formatRub, kopToRubString } from "@/lib/money";
import { addDays, dateOnlyToString, formatDateRu, formatDateTimeRu, shopDate } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { imageUrl } from "@/lib/images";
import { Flash, type SP } from "@/components/admin/flash";
import { Badge, Notice } from "@/components/ui";
import { confirmAction, dismissCancelRequestAction, photoAction, proposeAction, refundAction, rejectAction, statusAction, syncAction } from "./actions";

export default async function AdminOrder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, requireStaffPage()]);
  const o = await prisma.order.findUnique({
    where: { id },
    include: {
      items: true,
      deliverySlot: true,
      customRequest: true,
      proposals: { orderBy: { createdAt: "desc" }, include: { createdBy: true } },
      history: { orderBy: { createdAt: "desc" } },
      payments: { include: { refunds: true }, orderBy: { createdAt: "desc" } },
      photos: true,
      reservations: { where: { status: "ACTIVE" } },
      promoCode: true,
    },
  });
  if (!o) notFound();
  const no = formatOrderNumber(o.number);
  const paid = ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUND_PENDING"].includes(o.paymentStatus);
  const succeeded = o.payments.find((p) => p.status === "SUCCEEDED");
  const refundedKop = succeeded?.refunds.filter((r) => r.status !== "FAILED").reduce((s, r) => s + r.amountKop, 0) ?? 0;
  const next = staffNextStatuses(o.fulfillmentStatus, { kind: o.kind, paymentStatus: o.paymentStatus, deliveryMethod: o.deliveryMethod });
  const canDecide = o.fulfillmentStatus === "PENDING_APPROVAL" || o.fulfillmentStatus === "CHANGES_PROPOSED";
  const preDate = o.readyAt ? shopDate(o.readyAt) : dateOnlyToString(o.deliveryDate);
  const B = (fn: (id: string, fd: FormData) => Promise<void>) => fn.bind(null, o.id);
  const today = shopDate();
  return (
    <>
      <Link href="/admin" className="text-sm muted">← Все заказы</Link>
      <Flash sp={sp} />
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-2">Заказ {no}</h1>
        <Badge tone={o.fulfillmentStatus === "ISSUE" ? "red" : "accent"}>{FULFILLMENT_LABEL_STAFF[o.fulfillmentStatus]}</Badge>
        <Badge tone={paid ? "green" : "gray"}>{PAYMENT_LABEL[o.paymentStatus]}</Badge>
        {o.kind === "CUSTOM" && <Badge tone="accent">Индивидуальный</Badge>}
        {o.items.some((i) => (i.snapshot as unknown as ItemSnapshot).isDemo) && <Badge tone="amber">ТЕСТ-товары</Badge>}
      </div>
      {o.cancelRequestedAt && (
        <Notice tone="red">
          Покупатель просит отменить оплаченный заказ ({formatDateTimeRu(o.cancelRequestedAt)}){o.cancelReason ? `: «${o.cancelReason}»` : ""}. Свяжитесь с покупателем и оформите возврат ниже — либо закройте запрос, если договорились иначе.
          <form action={B(dismissCancelRequestAction)} className="flex gap-2 mt-2">
            <input name="note" className="field !min-h-10 text-sm" placeholder="О чём договорились" />
            <button className="btn-secondary btn-sm">Закрыть запрос</button>
          </form>
        </Notice>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-4">
          <section className="card p-4">
            <h2 className="h2 mb-3">Состав</h2>
            <ul className="flex flex-col gap-3">
              {o.items.map((i) => {
                const s = i.snapshot as unknown as ItemSnapshot;
                return (
                  <li key={i.id} className="border-b border-linen pb-3 last:border-0">
                    <div className="flex justify-between gap-2 font-medium"><span>{s.name} × {i.quantity}</span><span className="tabular-nums">{formatRub(i.lineTotalKop)}</span></div>
                    {s.breakdown?.filter((b) => b.kind !== "BASE").map((b, k) => (
                      <p key={k} className="text-sm muted flex justify-between"><span>{b.name} — {b.quantity} шт.</span><span>{formatRub(b.totalKop)}</span></p>
                    ))}
                    {s.composition && <p className="text-sm muted">{s.composition}</p>}
                    {s.tracksStock && <p className="text-xs text-sage">Готовый товар со склада</p>}
                    {i.discountKop > 0 && <p className="text-xs text-sage">Скидка {formatRub(i.discountKop)}</p>}
                  </li>
                );
              })}
            </ul>
            <dl className="text-sm mt-3 flex flex-col gap-1">
              {o.discountKop > 0 && <div className="flex justify-between"><dt>Скидка{o.promoCode ? ` (промокод ${o.promoCode.code})` : ""}</dt><dd>−{formatRub(o.discountKop)}</dd></div>}
              <div className="flex justify-between"><dt>Доставка</dt><dd>{formatRub(o.deliveryPriceKop)}</dd></div>
              <div className="flex justify-between font-semibold text-base"><dt>Итого{o.isPriceFinal ? "" : " (предварительно)"}</dt><dd>{formatRub(o.totalKop)}</dd></div>
            </dl>
            {o.reservations.length > 0 && <p className="text-xs muted mt-2">Резерв готовых позиций до {formatDateTimeRu(o.reservations[0].expiresAt)}</p>}
          </section>

          {o.customRequest && (
            <section className="card p-4 text-sm flex flex-col gap-1">
              <h2 className="h2 mb-2">Пожелания покупателя</h2>
              <p><b>Бюджет:</b> {formatRub(o.customRequest.budgetKop)}</p>
              {o.customRequest.preferredFlowers && <p><b>Цветы:</b> {o.customRequest.preferredFlowers}</p>}
              {o.customRequest.preferredColors && <p><b>Оттенки:</b> {o.customRequest.preferredColors}</p>}
              {o.customRequest.occasion && <p><b>Повод:</b> {o.customRequest.occasion}</p>}
              {o.customRequest.sizeNotes && <p><b>Размер/оформление:</b> {o.customRequest.sizeNotes}</p>}
              {o.customRequest.addonsWanted && <p><b>Дополнительно:</b> {o.customRequest.addonsWanted}</p>}
              {o.customRequest.comment && <p><b>Комментарий:</b> {o.customRequest.comment}</p>}
              {o.customRequest.referenceImageKeys.length > 0 && (
                <div className="flex gap-2 mt-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {o.customRequest.referenceImageKeys.map((k) => <a key={k} href={signPrivateKey(k)} target="_blank"><img src={signPrivateKey(k)} alt="Референс" className="size-24 rounded-xl object-cover" /></a>)}
                </div>
              )}
            </section>
          )}

          {canDecide && (
            <section className="card p-4 flex flex-col gap-4">
              <h2 className="h2">Решение по заказу</h2>
              {!(o.kind === "CUSTOM" && !o.isPriceFinal) && (
                <form action={B(confirmAction)} className="flex flex-col gap-2">
                  <input type="hidden" name="version" value={o.version} />
                  <p className="text-sm">Проверьте фактическое количество цветов. Подтверждая, вы фиксируете состав и цену {formatRub(o.totalKop)} — покупатель получит возможность оплатить.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label><span className="label">Будет готов (дата)</span><input type="date" name="readyDate" className="field" defaultValue={preDate} min={today} /></label>
                    <label><span className="label">к (время)</span><input type="time" name="readyTime" className="field" defaultValue={o.deliverySlot?.startTime ?? ""} /></label>
                  </div>
                  <button className="btn-primary">Подтвердить наличие и цену</button>
                </form>
              )}
              <details open={o.kind === "CUSTOM" && !o.isPriceFinal}>
                <summary className="cursor-pointer font-medium">{o.kind === "CUSTOM" ? "Предложить состав и цену" : "Предложить замену / изменение"}</summary>
                <form action={B(proposeAction)} className="flex flex-col gap-3 mt-3">
                  {[...o.items.filter((i) => i.productType !== "CUSTOM" || o.kind !== "CUSTOM"), null, null].map((i, idx) => {
                    const s = i ? (i.snapshot as unknown as ItemSnapshot) : null;
                    return (
                      <fieldset key={idx} className="rounded-xl border border-linen p-3 grid gap-2 sm:grid-cols-[1fr_80px_120px]">
                        <input name={`name_${idx}`} className="field" placeholder={i ? "" : "Новая позиция (необязательно)"} defaultValue={s?.name ?? ""} />
                        <input name={`qty_${idx}`} className="field" inputMode="numeric" defaultValue={i?.quantity ?? 1} aria-label="Количество" />
                        <input name={`price_${idx}`} className="field" inputMode="decimal" defaultValue={i ? kopToRubString(i.unitPriceKop) : ""} placeholder="Цена за шт., ₽" aria-label="Цена за штуку, ₽" />
                        <input name={`comp_${idx}`} className="field sm:col-span-3" placeholder="Состав (виден покупателю)" defaultValue={s?.composition ?? s?.selectedColors?.join(", ") ?? ""} />
                        <input type="hidden" name={`pid_${idx}`} value={i?.productId ?? ""} />
                        <input type="hidden" name={`ptype_${idx}`} value={i?.productType ?? "CUSTOM"} />
                        <input type="hidden" name={`stock_${idx}`} value={s?.tracksStock ? "1" : "0"} />
                        {i && <label className="text-sm flex items-center gap-2"><input type="checkbox" name={`remove_${idx}`} className="size-4" /> убрать позицию</label>}
                      </fieldset>
                    );
                  })}
                  <div className="grid grid-cols-2 gap-2">
                    <label><span className="label">Скидка, ₽</span><input name="discount" className="field" inputMode="decimal" defaultValue={kopToRubString(o.discountKop)} /></label>
                    <label><span className="label">Доставка, ₽</span><input name="delivery" className="field" inputMode="decimal" defaultValue={kopToRubString(o.deliveryPriceKop)} /></label>
                    <label><span className="label">Готов (дата)</span><input type="date" name="readyDate" className="field" defaultValue={preDate} /></label>
                    <label><span className="label">время</span><input type="time" name="readyTime" className="field" defaultValue={o.deliverySlot?.startTime ?? ""} /></label>
                  </div>
                  <label><span className="label">Сообщение покупателю</span><textarea name="message" className="field" rows={2} placeholder="Например: красных роз не хватает, предлагаем белые" /></label>
                  <p className="text-xs muted">Покупатель увидит новый состав и окончательную цену и должен согласиться до оплаты.</p>
                  <button className="btn-secondary">Отправить предложение</button>
                </form>
              </details>
              <details>
                <summary className="cursor-pointer font-medium text-danger">Отклонить заказ</summary>
                <form action={B(rejectAction)} className="flex flex-col gap-2 mt-3">
                  <textarea name="reason" className="field" rows={2} required placeholder="Причина (увидит покупатель)" />
                  <button className="btn-danger">Отклонить</button>
                </form>
              </details>
            </section>
          )}

          {next.length > 0 && (
            <section className="card p-4 flex flex-col gap-3">
              <h2 className="h2">Ход выполнения</h2>
              <div className="flex flex-wrap gap-2">
                {next.map((to) => (
                  <form key={to} action={B(statusAction)}>
                    <input type="hidden" name="to" value={to} />
                    <input type="hidden" name="version" value={o.version} />
                    <button className={to === "ISSUE" ? "btn-danger btn-sm" : "btn-primary btn-sm"}>{to === "ISSUE" ? "Отметить проблему" : `→ ${FULFILLMENT_LABEL_STAFF[to]}`}</button>
                  </form>
                ))}
              </div>
              {o.fulfillmentStatus === "ISSUE" && o.statusBeforeIssue && <p className="text-xs muted">До проблемы заказ был в статусе «{FULFILLMENT_LABEL_STAFF[o.statusBeforeIssue]}».</p>}
            </section>
          )}

          {paid && (
            <section className="card p-4 flex flex-col gap-2">
              <h2 className="h2">Фото готового букета</h2>
              <div className="flex gap-2 flex-wrap">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {o.photos.map((p) => <img key={p.id} src={imageUrl(p.storageKey)!} alt="" className="size-24 rounded-xl object-cover" />)}
              </div>
              <form action={B(photoAction)} className="flex gap-2 items-center flex-wrap">
                <input type="file" name="photo" accept="image/*" capture="environment" className="text-sm" />
                <button className="btn-secondary btn-sm">Загрузить</button>
              </form>
            </section>
          )}

          <section className="card p-4">
            <h2 className="h2 mb-2">История</h2>
            <ul className="text-sm flex flex-col gap-1.5">
              {o.history.map((h) => (
                <li key={h.id} className="flex gap-3">
                  <span className="muted tabular-nums shrink-0">{formatDateTimeRu(h.createdAt)}</span>
                  <span>
                    {h.field === "PAYMENT" ? "Оплата: " : ""}{h.fromStatus !== h.toStatus ? `${h.fromStatus} → ${h.toStatus}` : ""} <span className="muted">({{ CUSTOMER: "покупатель", STAFF: "сотрудник", SYSTEM: "система", PROVIDER: "платёжный сервис" }[h.actorType]})</span>
                    {h.note && <span className="block muted">{h.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className="card p-4 text-sm flex flex-col gap-1.5">
            <h2 className="h2 mb-1">Покупатель</h2>
            <p>{o.customerName}</p>
            <p><a className="underline" href={`tel:${o.customerPhone}`}>{formatPhone(o.customerPhone)}</a></p>
            {o.recipientName && <p>Получатель: {o.recipientName}{o.recipientPhone ? <>, <a className="underline" href={`tel:${o.recipientPhone}`}>{formatPhone(o.recipientPhone)}</a></> : null}</p>}
            <p className="pt-2 font-medium">{o.deliveryMethod === "DELIVERY" ? "Доставка" : "Самовывоз"}: {formatDateRu(dateOnlyToString(o.deliveryDate))}{o.deliverySlot ? `, ${o.deliverySlot.startTime}–${o.deliverySlot.endTime}` : ""}</p>
            {o.deliveryAddress && <p>{o.deliveryAddress}</p>}
            {o.readyAt && <p>Готов к: {formatDateTimeRu(o.readyAt)}</p>}
            {o.cardText && <p className="pt-2"><b>Открытка:</b> «{o.cardText}»</p>}
            {o.floristComment && <p><b>Комментарий:</b> {o.floristComment}</p>}
            {o.rejectReason && <p className="text-danger">Причина отказа: {o.rejectReason}</p>}
            <p className="text-xs muted pt-2">Создан {formatDateTimeRu(o.createdAt)}</p>
          </section>

          <section className="card p-4 text-sm flex flex-col gap-2">
            <h2 className="h2">Оплата</h2>
            {o.payments.length === 0 && <p className="muted">Платежей нет</p>}
            {o.payments.map((p) => (
              <div key={p.id} className="border-b border-linen pb-2 last:border-0">
                <p className="flex justify-between"><span>{p.provider}{p.isTest ? " (ТЕСТ)" : ""}</span><span>{formatRub(p.amountKop)}</span></p>
                <p className="muted">{p.status}{p.paidAt ? ` · ${formatDateTimeRu(p.paidAt)}` : ` · создан ${formatDateTimeRu(p.createdAt)}`}</p>
                {p.refunds.map((r) => <p key={r.id} className="text-xs">Возврат {formatRub(r.amountKop)} — {r.status} · {r.reason}</p>)}
              </div>
            ))}
            {o.payments.some((p) => p.status === "PENDING") && (
              <form action={syncAction.bind(null, o.id)}><button className="btn-secondary btn-sm">Сверить статус с платёжным сервисом</button></form>
            )}
            {user.role === "ADMIN" && succeeded && refundedKop < succeeded.amountKop && (
              <details className="pt-2">
                <summary className="cursor-pointer font-medium">Оформить возврат</summary>
                <form action={B(refundAction)} className="flex flex-col gap-2 mt-2">
                  <label><span className="label">Сумма, ₽ (доступно {formatRub(succeeded.amountKop - refundedKop)})</span><input name="amount" className="field" inputMode="decimal" defaultValue={kopToRubString(succeeded.amountKop - refundedKop)} /></label>
                  <textarea name="reason" className="field" rows={2} required placeholder="Причина возврата" />
                  <label className="flex gap-2 items-center"><input type="checkbox" name="cancel" className="size-4" defaultChecked={!!o.cancelRequestedAt} /> Отменить заказ</label>
                  <button className="btn-danger btn-sm">Вернуть деньги</button>
                  <p className="text-xs muted">Статус возврата меняется только по подтверждению платёжного сервиса.</p>
                </form>
              </details>
            )}
          </section>
          <p className="text-xs muted">Ссылка покупателя на заказ не хранится в системе. Если покупатель её потерял — подскажите открыть «Мои заказы» на том же телефоне.</p>
          <p className="text-xs muted">Срок: {addDays(today, 0) === dateOnlyToString(o.deliveryDate) ? "сегодня" : formatDateRu(dateOnlyToString(o.deliveryDate))}</p>
        </aside>
      </div>
    </>
  );
}
