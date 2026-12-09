"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatRub } from "@/lib/money";
import { api, cart } from "./cart-store";

interface Option { id: string; color: string; priceKop: number; available: boolean }
interface Ingredient { id: string; flowerTypeName: string; quantity: number; isRequired: boolean; defaultVariantId: string; options: Option[] }
interface Line { kind: string; name: string; quantity: number; unitPriceKop: number; totalKop: number }

export function AddToCart(props: {
  productId: string;
  name: string;
  imageKey: string | null;
  type: "READY" | "STANDARD" | "ADDON";
  ingredients: Ingredient[];
  initialBreakdown: Line[];
  initialPriceKop: number | null;
  disabledReason?: string | null;
  maxQty?: number | null;
}) {
  const [selection, setSelection] = useState<Record<string, string>>(() => Object.fromEntries(props.ingredients.filter((i) => i.options.length > 1).map((i) => [i.id, i.defaultVariantId])));
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState<{ unit: number | null; lines: Line[] }>({ unit: props.initialPriceKop, lines: props.initialBreakdown });
  const [err, setErr] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const key = useMemo(() => JSON.stringify(selection), [selection]);

  // Цена считается на сервере (ТЗ §4.4)
  useEffect(() => {
    if (props.type !== "STANDARD" || props.disabledReason) return;
    let cancelled = false;
    api<{ items: { unitPriceKop: number; breakdown: Line[] }[]; errors: string[] }>("/api/cart/quote", { method: "POST", json: { items: [{ productId: props.productId, quantity: 1, selection }], deliveryMethod: "PICKUP" } })
      .then((q) => {
        if (cancelled) return;
        if (q.errors.length) setErr(q.errors[0]);
        else {
          setErr(null);
          setPrice({ unit: q.items[0].unitPriceKop, lines: q.items[0].breakdown });
        }
      })
      .catch((e) => !cancelled && setErr(e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const add = () => {
    cart.add({ productId: props.productId, quantity: qty, selection, name: props.name, imageKey: props.imageKey });
    setAdded(true);
  };

  return (
    <div className="flex flex-col gap-5">
      {props.ingredients.filter((i) => i.options.length > 1).map((ing) => (
        <fieldset key={ing.id}>
          <legend className="label">{ing.flowerTypeName} — {ing.quantity} шт., цвет:</legend>
          <div className="flex flex-wrap gap-2">
            {ing.options.map((o) => (
              <button
                key={o.id}
                type="button"
                disabled={!o.available}
                onClick={() => setSelection((s) => ({ ...s, [ing.id]: o.id }))}
                aria-pressed={selection[ing.id] === o.id}
                className={`chip !text-sm !py-2 !px-4 border min-h-11 ${selection[ing.id] === o.id ? "bg-ink text-white border-ink" : "bg-white border-linen"} disabled:opacity-40 disabled:line-through`}
                title={o.available ? undefined : "Нет в наличии"}
              >
                {o.color}{!o.available && " — нет"}
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      {price.lines.length > 0 && props.type === "STANDARD" && (
        <div className="card p-4">
          <p className="font-medium mb-2">Из чего складывается цена</p>
          <ul className="text-sm flex flex-col gap-1.5">
            {price.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="muted">{l.name}{l.quantity > 1 ? ` — ${l.quantity} шт. × ${formatRub(l.unitPriceKop)}` : ""}</span>
                <span className="tabular-nums shrink-0">{formatRub(l.totalKop)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between font-semibold mt-3 pt-3 border-t border-linen"><span>Итого</span><span className="tabular-nums">{price.unit != null ? formatRub(price.unit) : "—"}</span></div>
        </div>
      )}

      {err && <p className="text-sm text-danger">{err}</p>}
      {props.disabledReason ? (
        <p className="text-sm muted">{props.disabledReason}</p>
      ) : (
        <div className="flex gap-3 items-center sticky bottom-3 sm:static bg-cream/95 sm:bg-transparent py-2 -mx-1 px-1 rounded-full">
          <div className="flex items-center border border-linen rounded-full bg-white">
            <button type="button" className="size-12 text-xl" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Меньше">−</button>
            <span className="w-8 text-center tabular-nums" aria-live="polite">{qty}</span>
            <button type="button" className="size-12 text-xl" onClick={() => setQty((q) => Math.min(props.maxQty ?? 20, q + 1))} aria-label="Больше">+</button>
          </div>
          {added ? (
            <Link href="/cart" className="btn-primary flex-1">В корзине — оформить</Link>
          ) : (
            <button type="button" className="btn-primary flex-1" disabled={!!err} onClick={add}>
              В корзину{price.unit != null ? ` · ${formatRub(price.unit * qty)}` : ""}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
