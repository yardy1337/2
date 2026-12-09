import { notFound } from "next/navigation";
import { getSettings } from "@/server/settings";
import { formatRub } from "@/lib/money";
import { Notice } from "@/components/ui";

const TITLES: Record<string, string> = {
  privacy: "Обработка персональных данных",
  offer: "Публичная оферта",
  returns: "Отмена заказа и возврат",
  delivery: "Доставка и оплата",
};

export default async function InfoPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  if (!TITLES[page]) notFound();
  const s = await getSettings();
  const text = page === "privacy" ? s.privacyPolicyText : page === "offer" ? s.offerText : page === "returns" ? s.returnPolicyText : "";
  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-4">
      <h1 className="h1">{TITLES[page]}</h1>
      {page === "delivery" ? (
        <div className="flex flex-col gap-3 leading-relaxed">
          <p>Самовывоз: {s.address} — бесплатно.</p>
          <p>Доставка: {s.deliveryZoneText || "зона доставки уточняется"} — от {formatRub(s.deliveryBasePriceKop)}. Вы выбираете интервал; точное время прибытия курьера не гарантируется.</p>
          <p>Готовые букеты оплачиваются сразу. Букеты на заказ и индивидуальные композиции — после подтверждения флористом: деньги не списываются, пока магазин не проверит наличие цветов.</p>
          <p>Оплата проходит на защищённой странице платёжного сервиса. Чек направляется в соответствии с 54-ФЗ.</p>
        </div>
      ) : text ? (
        <div className="whitespace-pre-wrap leading-relaxed">{text}</div>
      ) : (
        <Notice tone="amber">Текст документа ещё не заполнен владельцем магазина (раздел «Настройки» в панели магазина). ТРЕБУЕТ ЗАПОЛНЕНИЯ перед запуском.</Notice>
      )}
      {(s.legalName || s.legalInn) && <p className="text-sm muted">{s.legalName}{s.legalInn ? `, ИНН ${s.legalInn}` : ""}{s.legalOgrn ? `, ОГРН ${s.legalOgrn}` : ""}</p>}
    </div>
  );
}
