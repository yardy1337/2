"use client";
import Link from "next/link";
import { useMemo } from "react";
import { myOrders, useHydrated } from "@/components/shop/cart-store";
import { Empty } from "@/components/ui";

export default function MyOrders() {
  const hydrated = useHydrated();
  const list = useMemo(() => (hydrated ? myOrders.list() : null), [hydrated]);
  if (!list) return null;
  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-4">
      <h1 className="h1">Мои заказы</h1>
      <p className="muted text-sm">Список хранится только на этом устройстве. Ссылку на заказ можно открыть и с другого телефона.</p>
      {list.length === 0 ? (
        <Empty title="Здесь пока пусто" text="Оформленные на этом устройстве заказы появятся здесь." action={<Link href="/catalog" className="btn-primary">В каталог</Link>} />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((o) => (
            <li key={o.token}>
              <Link href={`/order/${o.token}`} className="card p-4 flex justify-between items-center">
                <span className="font-medium">Заказ {o.number}</span>
                <span className="text-sm muted">{new Date(o.createdAt).toLocaleDateString("ru-RU")} →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
