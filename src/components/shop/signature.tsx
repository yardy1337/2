"use client";

import { useState } from "react";
import Link from "next/link";
import { formatRub } from "@/lib/money";
import { cart } from "./cart-store";

export interface SigOption { id: string; slug: string; n: number; priceKop: number | null; imageKey: string | null; name: string; available: boolean }

/* Фирменный букет «Аленький цветочек»: выбор количества роз → цена из каталога → в корзину.
   Цена — та же, что считает сервер для карточки товара (розы + работа + упаковка). */
export function SignaturePicker({ options }: { options: SigOption[] }) {
  const [sel, setSel] = useState(() => options.find((o) => o.n === 15 && o.available) ?? options.find((o) => o.available) ?? options[0]);
  const [added, setAdded] = useState<string | null>(null);
  if (!sel) return null;
  const word = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "алая роза" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "алые розы" : "алых роз");

  return (
    <div className="flex flex-col items-center">
      <div className="inline-flex flex-wrap justify-center gap-1.5 p-1.5 border border-linen rounded-full mt-7" role="group" aria-label="Количество роз">
        {options.map((o, i) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={o.id === sel.id}
            disabled={!o.available}
            onClick={() => { setSel(o); setAdded(null); }}
            className="rounded-full px-4 sm:px-[18px] py-2.5 text-[15px] text-ink/75 transition-colors aria-pressed:bg-ink aria-pressed:text-lac disabled:opacity-35 hover:text-ink"
          >
            {o.n}{i === 0 ? " роз" : ""}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4 mt-7">
        <p className="font-display text-[44px] leading-none tabular-nums" aria-live="polite">
          {sel.priceKop != null ? formatRub(sel.priceKop) : "цена по запросу"}
        </p>
        {added === sel.id ? (
          <Link href="/cart" className="btn-primary !px-7">В корзине — оформить</Link>
        ) : (
          <button
            type="button"
            className="btn-primary shine !px-8"
            disabled={!sel.available}
            onClick={() => { cart.add({ productId: sel.id, quantity: 1, selection: {}, name: sel.name, imageKey: sel.imageKey }); setAdded(sel.id); }}
          >
            В корзину
          </button>
        )}
      </div>
      <p className="mt-3 text-[13px] text-ink-soft">
        Букет на заказ: флорист подтвердит наличие роз, оплата — после подтверждения. <Link href={`/product/${sel.slug}`} className="text-gold-2 underline decoration-gold/40 underline-offset-4">Подробнее</Link>
      </p>
      <dl className="grid grid-cols-2 sm:flex justify-center mt-10 sm:mt-12 gap-y-4">
        {[
          [String(sel.n), word(sel.n)],
          ["1", "открытка с вашими словами"],
          ["лента", "атласная, цвета киновари"],
          ["сегодня", "если успеваем к интервалу"],
        ].map(([b, t], i) => (
          <div key={t} className={`px-4 sm:px-7 text-center ${i ? "sm:border-l border-linen" : ""}`}>
            <dt className="font-display text-[26px] leading-tight text-ink">{b}</dt>
            <dd className="text-[14px] text-ink-soft">{t}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
