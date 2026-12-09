"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatRub } from "@/lib/money";
import { Empty, Notice, ProductImage } from "../ui";
import { api, cart, useCart } from "./cart-store";
import type { QuoteResult } from "./quote-types";

export function CartView({ suggestionsCatalog }: { suggestionsCatalog: Record<string, { name: string; priceKop: number | null; imageKey: string | null }> }) {
  const items = useCart();
  const [promo, setPromo] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [q, setQ] = useState<QuoteResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // восстановление из sessionStorage после гидратации (на сервере его нет)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAppliedPromo(sessionStorage.getItem("nastenka.promo"));
  }, []);

  const sig = JSON.stringify(items.map((i) => [i.productId, i.quantity, i.selection])) + appliedPromo;
  useEffect(() => {
    if (!items.length) return; // при пустой корзине расчёт не показывается
    let off = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- индикатор загрузки запроса к серверу
    setLoading(true);
    api<QuoteResult>("/api/cart/quote", { method: "POST", json: { items: items.map(({ productId, quantity, selection }) => ({ productId, quantity, selection })), promoCode: appliedPromo, deliveryMethod: "PICKUP" } })
      .then((r) => !off && (setQ(r), setErr(null)))
      .catch((e) => !off && setErr(e.message))
      .finally(() => !off && setLoading(false));
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  if (!items.length) {
    return <Empty title="Корзина пуста" text="Загляните в каталог — там готовые букеты и букеты на заказ." action={<Link href="/catalog" className="btn-primary">В каталог</Link>} />;
  }

  const applyPromo = () => {
    const code = promo.trim();
    setAppliedPromo(code || null);
    if (code) sessionStorage.setItem("nastenka.promo", code);
    else sessionStorage.removeItem("nastenka.promo");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <ul className="flex flex-col gap-3">
        {items.map((it, idx) => {
          const qi = q?.items.find((x) => x.key === String(idx));
          return (
            <li key={idx} className="card p-3 flex gap-3">
              <ProductImage k={it.imageKey} alt={it.name} className="size-20 rounded-xl shrink-0" />
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <div className="flex justify-between gap-2">
                  <p className="font-medium leading-snug">{it.name}</p>
                  <button className="text-sm muted underline shrink-0" onClick={() => cart.remove(idx)}>Удалить</button>
                </div>
                {qi?.type === "STANDARD" && qi.selectedColors.length > 0 && <p className="text-xs muted">{qi.selectedColors.join(", ")}</p>}
                {qi?.needsApproval && <p className="text-xs text-warn">Нужно подтверждение флориста</p>}
                {qi?.error && <p className="text-xs text-danger">{qi.error}</p>}
                <div className="flex items-center justify-between mt-auto">
                  <div className="flex items-center border border-linen rounded-full">
                    <button className="size-10" onClick={() => cart.setQty(idx, it.quantity - 1)} aria-label="Меньше">−</button>
                    <span className="w-6 text-center tabular-nums">{it.quantity}</span>
                    <button className="size-10" onClick={() => cart.setQty(idx, it.quantity + 1)} aria-label="Больше">+</button>
                  </div>
                  <div className="text-right">
                    {qi && qi.discountKop > 0 && <p className="text-xs muted line-through tabular-nums">{formatRub(qi.unitPriceKop * qi.quantity)}</p>}
                    <p className="font-semibold tabular-nums">{qi ? formatRub(qi.lineTotalKop) : "…"}</p>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
        {q?.suggestions.map((s) => {
          const p = suggestionsCatalog[s.targetProductId];
          if (!p) return null;
          return (
            <li key={s.promotionId} className="rounded-[var(--radius-card)] bg-sand p-3 flex gap-3 items-center">
              <ProductImage k={p.imageKey} alt={p.name} className="size-14 rounded-xl shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-accent font-medium">Специальное предложение</p>
                <p className="text-sm">{s.title}</p>
              </div>
              <button className="btn-secondary btn-sm" onClick={() => cart.add({ productId: s.targetProductId, quantity: 1, selection: {}, name: p.name, imageKey: p.imageKey })}>Добавить</button>
            </li>
          );
        })}
      </ul>

      <aside className="card p-4 h-fit flex flex-col gap-3 lg:sticky lg:top-20">
        <div className="flex gap-2">
          <input className="field" placeholder="Промокод" value={promo} onChange={(e) => setPromo(e.target.value)} aria-label="Промокод" />
          <button className="btn-secondary" onClick={applyPromo}>Применить</button>
        </div>
        {appliedPromo && q?.promoCodeMessage && <p className="text-xs text-warn">{q.promoCodeMessage}</p>}
        {q && (
          <dl className="text-sm flex flex-col gap-1.5">
            <div className="flex justify-between"><dt className="muted">Товары</dt><dd className="tabular-nums">{formatRub(q.itemsTotalKop)}</dd></div>
            {q.applied.map((a) => (
              <div key={a.id} className="flex justify-between text-sage"><dt>{a.title}</dt><dd className="tabular-nums">−{formatRub(a.amountKop)}</dd></div>
            ))}
            <div className="flex justify-between"><dt className="muted">Доставка</dt><dd className="muted">на следующем шаге</dd></div>
            <div className="flex justify-between text-lg font-semibold pt-2 border-t border-linen"><dt>{q.isPriceFinal ? "Итого" : "Предварительно"}</dt><dd className="tabular-nums">{formatRub(q.totalKop)}</dd></div>
          </dl>
        )}
        {q?.kind === "NEEDS_APPROVAL" && (
          <Notice tone="amber">
            В корзине есть букеты на заказ. Сначала флорист проверит наличие{q.items.some((i) => i.type === "READY") ? " — в том числе готовых букетов," : ""} и подтвердит заказ, затем вы оплатите всё одним платежом.
          </Notice>
        )}
        {err && <Notice tone="red">{err}</Notice>}
        {q && q.errors.length > 0 && <Notice tone="red">{q.errors[0]}</Notice>}
        <Link href="/checkout" aria-disabled={!q || q.errors.length > 0 || loading} className={`btn-primary ${!q || q.errors.length > 0 ? "pointer-events-none opacity-50" : ""}`}>Оформить заказ</Link>
      </aside>
    </div>
  );
}
