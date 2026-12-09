import { CheckoutForm } from "@/components/shop/checkout-form";
import { addDays, formatDateRu, shopDate } from "@/lib/time";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Оформление заказа" };

export default async function CheckoutPage() {
  const s = await getSettings();
  const today = shopDate();
  const dates = Array.from({ length: s.slotDaysAhead }, (_, i) => {
    const v = addDays(today, i);
    return { value: v, label: i === 0 ? "Сегодня" : i === 1 ? "Завтра" : formatDateRu(v) };
  });
  return (
    <div className="flex flex-col gap-5">
      <h1 className="h1">Оформление заказа</h1>
      <p className="muted -mt-3">Регистрация не нужна.</p>
      <CheckoutForm dates={dates} shopAddress={s.address} />
    </div>
  );
}
