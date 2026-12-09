import { CustomForm } from "@/components/shop/custom-form";
import { addDays, formatDateRu, shopDate } from "@/lib/time";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Индивидуальный заказ" };

export default async function CustomPage() {
  const s = await getSettings();
  const today = shopDate();
  const dates = Array.from({ length: s.slotDaysAhead }, (_, i) => {
    const v = addDays(today, i);
    return { value: v, label: i === 0 ? "Сегодня" : i === 1 ? "Завтра" : formatDateRu(v) };
  });
  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-4">
      <h1 className="h1">Индивидуальный заказ</h1>
      <p className="muted">Расскажите, какой букет вы хотите. Флорист предложит состав, цену и срок.</p>
      <CustomForm dates={dates} />
    </div>
  );
}
