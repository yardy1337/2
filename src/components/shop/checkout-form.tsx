"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatRub } from "@/lib/money";
import { Empty, Notice } from "../ui";
import { api, cart, myOrders, newIdempotencyKey, useCart } from "./cart-store";
import { DatePicker, SlotPicker } from "./slot-picker";
import type { QuoteResult } from "./quote-types";

const FORM_KEY = "nastenka.checkout.v1";

interface FormState {
  customerName: string;
  customerPhone: string;
  deliveryMethod: "PICKUP" | "DELIVERY";
  deliveryDate: string;
  slotId: string;
  deliveryAddress: string;
  otherRecipient: boolean;
  recipientName: string;
  recipientPhone: string;
  cardText: string;
  floristComment: string;
  consentPd: boolean;
}

export function CheckoutForm({ dates, shopAddress }: { dates: { value: string; label: string }[]; shopAddress: string }) {
  const items = useCart();
  const router = useRouter();
  const [f, setF] = useState<FormState>({
    customerName: "", customerPhone: "", deliveryMethod: "PICKUP", deliveryDate: dates[0]?.value ?? "", slotId: "", deliveryAddress: "",
    otherRecipient: false, recipientName: "", recipientPhone: "", cardText: "", floristComment: "", consentPd: false,
  });
  const [restored, setRestored] = useState(false);
  const [q, setQ] = useState<QuoteResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [promo, setPromo] = useState<string | null>(null);

  // Сохранение формы при случайном закрытии (ТЗ §14.3)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FORM_KEY) || "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- восстановление черновика из localStorage после гидратации
      if (saved) setF((x) => ({ ...x, ...saved, slotId: "", deliveryDate: dates.some((d) => d.value === saved.deliveryDate) ? saved.deliveryDate : x.deliveryDate, consentPd: false }));
    } catch {}
    setPromo(sessionStorage.getItem("nastenka.promo"));
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored) return;
    const { consentPd: _c, slotId: _s, ...rest } = f;
    localStorage.setItem(FORM_KEY, JSON.stringify(rest));
  }, [f, restored]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));
  const sig = JSON.stringify(items.map((i) => [i.productId, i.quantity, i.selection])) + f.deliveryMethod + f.slotId + promo + f.customerPhone.length;

  useEffect(() => {
    if (!items.length || !restored) return;
    let off = false;
    const t = setTimeout(() => {
      api<QuoteResult>("/api/cart/quote", { method: "POST", json: { items: items.map(({ productId, quantity, selection }) => ({ productId, quantity, selection })), promoCode: promo, deliveryMethod: f.deliveryMethod, slotId: f.slotId || null, customerPhone: f.customerPhone || null } })
        .then((r) => !off && setQ(r))
        .catch((e) => !off && setErr(e.message));
    }, 250);
    return () => {
      off = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, restored]);

  if (!items.length) return <Empty title="Корзина пуста" action={<Link href="/catalog" className="btn-primary">В каталог</Link>} />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!f.slotId) return setErr("Выберите интервал получения");
    if (!f.consentPd) return setErr("Нужно согласие на обработку персональных данных");
    setSending(true);
    let key = sessionStorage.getItem("nastenka.checkout.key");
    if (!key) {
      key = newIdempotencyKey();
      sessionStorage.setItem("nastenka.checkout.key", key);
    }
    try {
      const r = await api<{ orderNumber: string; accessToken: string; next: string; paymentUrl: string | null; paymentError?: string }>("/api/orders", {
        method: "POST",
        json: {
          idempotencyKey: key,
          items: items.map(({ productId, quantity, selection }) => ({ productId, quantity, selection })),
          promoCode: promo,
          deliveryMethod: f.deliveryMethod,
          slotId: f.slotId,
          deliveryDate: f.deliveryDate,
          customerName: f.customerName,
          customerPhone: f.customerPhone,
          deliveryAddress: f.deliveryMethod === "DELIVERY" ? f.deliveryAddress : null,
          recipientName: f.otherRecipient ? f.recipientName : null,
          recipientPhone: f.otherRecipient ? f.recipientPhone : null,
          cardText: f.cardText,
          floristComment: f.floristComment,
          consentPd: f.consentPd,
        },
      });
      sessionStorage.removeItem("nastenka.checkout.key");
      sessionStorage.removeItem("nastenka.promo");
      localStorage.removeItem(FORM_KEY);
      myOrders.add({ token: r.accessToken, number: r.orderNumber, createdAt: new Date().toISOString() });
      cart.clear();
      if (r.paymentUrl) {
        myOrders.setPaying(r.accessToken);
        window.location.href = r.paymentUrl;
      } else {
        router.push(`/order/${r.accessToken}?new=1`);
      }
    } catch (e2) {
      const m = (e2 as Error).message;
      // Повтор той же попытки безопасен; при ошибке данных — новый ключ на следующую попытку
      if (!/Нет связи/.test(m)) sessionStorage.removeItem("nastenka.checkout.key");
      setErr(m);
      setSending(false);
    }
  };

  const total = q?.totalKop;
  return (
    <form onSubmit={submit} className="grid gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px]" noValidate>
      <div className="flex flex-col gap-6 min-w-0">
        <section className="card p-4 flex flex-col gap-3">
          <h2 className="h2">Контакты</h2>
          <label><span className="label">Ваше имя</span><input className="field" required autoComplete="name" value={f.customerName} onChange={(e) => set("customerName", e.target.value)} /></label>
          <label><span className="label">Телефон</span><input className="field" required type="tel" inputMode="tel" autoComplete="tel" placeholder="+7 900 000-00-00" value={f.customerPhone} onChange={(e) => set("customerPhone", e.target.value)} /></label>
        </section>

        <section className="card p-4 flex flex-col gap-4">
          <h2 className="h2">Получение</h2>
          <div className="grid grid-cols-2 gap-2">
            {(["PICKUP", "DELIVERY"] as const).map((m) => (
              <button type="button" key={m} onClick={() => set("deliveryMethod", m)} aria-pressed={f.deliveryMethod === m}
                className={`rounded-xl border p-3 text-left min-h-14 ${f.deliveryMethod === m ? "border-ink bg-ink text-white" : "border-linen bg-white"}`}>
                <span className="block font-medium">{m === "PICKUP" ? "Самовывоз" : "Доставка"}</span>
                <span className="block text-xs opacity-80">{m === "PICKUP" ? "Бесплатно" : "По селу"}</span>
              </button>
            ))}
          </div>
          {f.deliveryMethod === "PICKUP" && <p className="text-sm muted">Забрать: {shopAddress}</p>}
          {f.deliveryMethod === "DELIVERY" && (
            <label><span className="label">Адрес доставки</span><textarea className="field" rows={2} autoComplete="street-address" value={f.deliveryAddress} onChange={(e) => set("deliveryAddress", e.target.value)} placeholder="Улица, дом, квартира" /></label>
          )}
          <div>
            <span className="label">Дата</span>
            <DatePicker dates={dates} value={f.deliveryDate} onChange={(v) => setF((x) => ({ ...x, deliveryDate: v, slotId: "" }))} />
          </div>
          <div>
            <span className="label">Интервал{f.deliveryMethod === "DELIVERY" ? " доставки (точное время курьера не гарантируется)" : ""}</span>
            <SlotPicker date={f.deliveryDate} method={f.deliveryMethod} prep={q?.prepMinutes ?? 60} value={f.slotId} onChange={(id) => set("slotId", id)} />
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-accent" checked={f.otherRecipient} onChange={(e) => set("otherRecipient", e.target.checked)} /> Получатель — другой человек</label>
          {f.otherRecipient && (
            <div className="grid sm:grid-cols-2 gap-3">
              <label><span className="label">Имя получателя</span><input className="field" value={f.recipientName} onChange={(e) => set("recipientName", e.target.value)} /></label>
              <label><span className="label">Телефон получателя{f.deliveryMethod === "DELIVERY" ? "" : " (необязательно)"}</span><input className="field" type="tel" inputMode="tel" value={f.recipientPhone} onChange={(e) => set("recipientPhone", e.target.value)} /></label>
            </div>
          )}
        </section>

        <section className="card p-4 flex flex-col gap-3">
          <h2 className="h2">Пожелания</h2>
          <label><span className="label">Текст открытки (необязательно)</span><textarea className="field" rows={2} maxLength={500} value={f.cardText} onChange={(e) => set("cardText", e.target.value)} /></label>
          <label><span className="label">Комментарий флористу (необязательно)</span><textarea className="field" rows={2} maxLength={1000} value={f.floristComment} onChange={(e) => set("floristComment", e.target.value)} /></label>
        </section>
      </div>

      <aside className="card p-4 h-fit flex flex-col gap-3 lg:sticky lg:top-20">
        <h2 className="h2">Ваш заказ</h2>
        {q && (
          <dl className="text-sm flex flex-col gap-1.5">
            {q.items.map((i) => (
              <div key={i.key} className="flex justify-between gap-2"><dt className="muted">{i.name} × {i.quantity}</dt><dd className="tabular-nums shrink-0">{formatRub(i.lineTotalKop)}</dd></div>
            ))}
            {q.applied.map((a) => <div key={a.id} className="flex justify-between text-sage"><dt>{a.title}</dt><dd>−{formatRub(a.amountKop)}</dd></div>)}
            <div className="flex justify-between"><dt className="muted">{f.deliveryMethod === "DELIVERY" ? "Доставка" : "Самовывоз"}</dt><dd className="tabular-nums">{q.deliveryPriceKop ? formatRub(q.deliveryPriceKop) : "0 ₽"}</dd></div>
            <div className="flex justify-between text-lg font-semibold pt-2 border-t border-linen"><dt>{q.isPriceFinal ? "К оплате" : "Предварительно"}</dt><dd className="tabular-nums">{total != null ? formatRub(total) : "…"}</dd></div>
          </dl>
        )}
        {q?.kind === "NEEDS_APPROVAL" ? (
          <Notice tone="amber">Сейчас деньги не спишутся. Флорист проверит наличие и подтвердит заказ — после этого на странице заказа появится кнопка оплаты.</Notice>
        ) : (
          <Notice>Букеты зарезервируем за вами на время оплаты. Оплата — на защищённой странице платёжного сервиса.</Notice>
        )}
        <label className="flex gap-2 text-sm items-start">
          <input type="checkbox" className="size-5 mt-0.5 accent-accent shrink-0" checked={f.consentPd} onChange={(e) => set("consentPd", e.target.checked)} />
          <span>Согласен(на) на <Link href="/info/privacy" target="_blank" className="underline">обработку персональных данных</Link> и с <Link href="/info/offer" target="_blank" className="underline">условиями заказа</Link></span>
        </label>
        {err && <Notice tone="red">{err}</Notice>}
        {q && q.errors.length > 0 && <Notice tone="red">{q.errors[0]}</Notice>}
        <button className="btn-primary" disabled={sending || !q || q.errors.length > 0}>
          {sending ? "Отправляем…" : q?.kind === "NEEDS_APPROVAL" ? "Отправить на подтверждение" : "Перейти к оплате"}
        </button>
      </aside>
    </form>
  );
}
