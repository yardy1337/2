"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Notice } from "../ui";
import { myOrders, newIdempotencyKey } from "./cart-store";
import { DatePicker, SlotPicker } from "./slot-picker";

const KEY = "nastenka.custom.v1";

export function CustomForm({ dates }: { dates: { value: string; label: string }[] }) {
  const router = useRouter();
  const [f, setF] = useState({
    budgetRub: "3000", preferredFlowers: "", preferredColors: "", occasion: "", sizeNotes: "", addonsWanted: "", comment: "",
    customerName: "", customerPhone: "", deliveryMethod: "PICKUP" as "PICKUP" | "DELIVERY", deliveryDate: dates[1]?.value ?? dates[0]?.value, slotId: "",
    deliveryAddress: "", recipientName: "", recipientPhone: "", cardText: "", consentPd: false,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- восстановление черновика из localStorage после гидратации
      if (s) setF((x) => ({ ...x, ...s, slotId: "", consentPd: false, deliveryDate: dates.some((d) => d.value === s.deliveryDate) ? s.deliveryDate : x.deliveryDate }));
    } catch {}
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready) localStorage.setItem(KEY, JSON.stringify({ ...f, consentPd: false }));
  }, [f, ready]);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!f.slotId) return setErr("Выберите интервал получения");
    if (!f.consentPd) return setErr("Нужно согласие на обработку персональных данных");
    setBusy(true);
    let key = sessionStorage.getItem("nastenka.custom.key");
    if (!key) sessionStorage.setItem("nastenka.custom.key", (key = newIdempotencyKey()));
    const fd = new FormData();
    for (const [k, v] of Object.entries(f)) fd.append(k, String(v));
    fd.append("idempotencyKey", key);
    files.forEach((file) => fd.append("photos", file));
    try {
      const res = await fetch("/api/custom-requests", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message ?? "Не удалось отправить заявку");
      sessionStorage.removeItem("nastenka.custom.key");
      localStorage.removeItem(KEY);
      myOrders.add({ token: data.accessToken, number: data.orderNumber, createdAt: new Date().toISOString() });
      router.push(`/order/${data.accessToken}?new=1`);
    } catch (e2) {
      const m = (e2 as Error).message;
      setErr(m === "Failed to fetch" ? "Нет связи с интернетом — данные формы сохранены, попробуйте ещё раз" : m);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <section className="card p-4 flex flex-col gap-3">
        <h2 className="h2">Ваша идея</h2>
        <label><span className="label">Бюджет, ₽</span><input className="field" inputMode="numeric" value={f.budgetRub} onChange={(e) => set("budgetRub", e.target.value.replace(/\D/g, ""))} /></label>
        <label><span className="label">Какие цветы нравятся</span><input className="field" placeholder="Например: пионовидные розы, эустома" value={f.preferredFlowers} onChange={(e) => set("preferredFlowers", e.target.value)} /></label>
        <label><span className="label">Любимые оттенки</span><input className="field" placeholder="Пастельные, белый с зеленью…" value={f.preferredColors} onChange={(e) => set("preferredColors", e.target.value)} /></label>
        <label><span className="label">Повод</span><input className="field" value={f.occasion} onChange={(e) => set("occasion", e.target.value)} /></label>
        <label><span className="label">Размер и оформление</span><input className="field" placeholder="Небольшой, в коробке, в корзине…" value={f.sizeNotes} onChange={(e) => set("sizeNotes", e.target.value)} /></label>
        <label><span className="label">Дополнительно (игрушка, сладости…)</span><input className="field" value={f.addonsWanted} onChange={(e) => set("addonsWanted", e.target.value)} /></label>
        <label><span className="label">Комментарий</span><textarea className="field" rows={3} value={f.comment} onChange={(e) => set("comment", e.target.value)} /></label>
        <label>
          <span className="label">Фото-пример (до 3 шт.)</span>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple className="block text-sm" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 3))} />
        </label>
      </section>
      <section className="card p-4 flex flex-col gap-3">
        <h2 className="h2">Контакты и получение</h2>
        <label><span className="label">Ваше имя</span><input className="field" autoComplete="name" value={f.customerName} onChange={(e) => set("customerName", e.target.value)} /></label>
        <label><span className="label">Телефон</span><input className="field" type="tel" inputMode="tel" autoComplete="tel" value={f.customerPhone} onChange={(e) => set("customerPhone", e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-2">
          {(["PICKUP", "DELIVERY"] as const).map((m) => (
            <button type="button" key={m} onClick={() => set("deliveryMethod", m)} aria-pressed={f.deliveryMethod === m} className={`rounded-xl border p-3 min-h-12 ${f.deliveryMethod === m ? "bg-ink text-white border-ink" : "bg-white border-linen"}`}>{m === "PICKUP" ? "Самовывоз" : "Доставка"}</button>
          ))}
        </div>
        {f.deliveryMethod === "DELIVERY" && <label><span className="label">Адрес</span><input className="field" value={f.deliveryAddress} onChange={(e) => set("deliveryAddress", e.target.value)} /></label>}
        <DatePicker dates={dates} value={f.deliveryDate} onChange={(v) => setF((x) => ({ ...x, deliveryDate: v, slotId: "" }))} />
        <SlotPicker date={f.deliveryDate} method={f.deliveryMethod} prep={120} value={f.slotId} onChange={(id) => set("slotId", id)} />
        <label><span className="label">Текст открытки (необязательно)</span><textarea className="field" rows={2} value={f.cardText} onChange={(e) => set("cardText", e.target.value)} /></label>
      </section>
      <Notice tone="amber">Стоимость определит флорист после согласования. Вы получите предложение с составом и ценой на странице заказа — оплата только после вашего согласия.</Notice>
      <label className="flex gap-2 text-sm items-start">
        <input type="checkbox" className="size-5 mt-0.5 accent-accent shrink-0" checked={f.consentPd} onChange={(e) => set("consentPd", e.target.checked)} />
        <span>Согласен(на) на <Link href="/info/privacy" target="_blank" className="underline">обработку персональных данных</Link></span>
      </label>
      {err && <Notice tone="red">{err}</Notice>}
      <button className="btn-primary" disabled={busy}>{busy ? "Отправляем…" : "Отправить заявку"}</button>
    </form>
  );
}
