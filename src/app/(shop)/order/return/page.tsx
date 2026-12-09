"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { myOrders, useHydrated } from "@/components/shop/cart-store";

/** Возврат со страницы оплаты: ничего не подтверждаем — открываем заказ, где сервер сам проверит статус у провайдера. */
export default function PaymentReturn() {
  const router = useRouter();
  const hydrated = useHydrated();
  const token = hydrated ? myOrders.paying() : null;
  const lost = hydrated && !token;
  useEffect(() => {
    if (token) router.replace(`/order/${token}`);
  }, [router, token]);
  return (
    <div className="max-w-md mx-auto text-center py-10">
      {lost ? (
        <>
          <p className="h2">Проверяем оплату</p>
          <p className="muted mt-2">Откройте заказ из раздела «Мои заказы» — статус оплаты обновится автоматически.</p>
          <Link href="/orders" className="btn-primary mt-5">Мои заказы</Link>
        </>
      ) : (
        <p className="muted">Открываем ваш заказ…</p>
      )}
    </div>
  );
}
