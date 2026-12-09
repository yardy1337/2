import { prisma } from "@/server/db";
import { requireStaff, requireStaffPage } from "@/server/auth/session";
import { act, int, str } from "@/server/http/action";
import { audit } from "@/server/audit";
import { getSettings } from "@/server/settings";
import { AppError } from "@/lib/errors";
import { Flash, type SP } from "@/components/admin/flash";
import { Notice } from "@/components/ui";

export const metadata = { title: "Настройки" };

async function save(fd: FormData) {
  "use server";
  await act("/admin/settings", async () => {
    const u = await requireStaff("ADMIN");
    const reservationMinutes = int(fd, "reservationMinutes", 15);
    if (reservationMinutes < 5 || reservationMinutes > 120) throw new AppError("BAD", "Время резерва — от 5 до 120 минут");
    const approvedPaymentHours = int(fd, "approvedPaymentHours", 24);
    if (approvedPaymentHours < 1 || approvedPaymentHours > 168) throw new AppError("BAD", "Срок оплаты — от 1 до 168 часов");
    await prisma.settings.update({
      where: { id: 1 },
      data: {
        shopName: str(fd, "shopName") || "Настенька", city: str(fd, "city"), address: str(fd, "address"), phone: str(fd, "phone"), workingHours: str(fd, "workingHours"),
        reservationMinutes, approvedPaymentHours,
        unavailableRecipeBehavior: str(fd, "behavior") === "HIDE" ? "HIDE" : "SHOW_DISABLED",
        legalName: str(fd, "legalName"), legalInn: str(fd, "legalInn"), legalOgrn: str(fd, "legalOgrn"),
        privacyPolicyText: str(fd, "privacy"), offerText: str(fd, "offer"), returnPolicyText: str(fd, "returns"),
      },
    });
    await audit(prisma, { actorUserId: u.id, action: "settings.update", entityType: "Settings", entityId: "1" });
    return "Настройки сохранены";
  });
}

export default async function Settings({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("ADMIN");
  const sp = await searchParams;
  const s = await getSettings();
  const missing = [!s.phone && "телефон", !s.legalName && "реквизиты", !s.privacyPolicyText && "политика ПДн", !s.offerText && "оферта", !s.returnPolicyText && "правила возврата"].filter(Boolean);
  return (
    <>
      <Flash sp={sp} />
      <h1 className="h1">Настройки магазина</h1>
      {missing.length > 0 && <Notice tone="amber">Перед запуском заполните: {missing.join(", ")}. Тексты документов лучше согласовать с юристом (152-ФЗ, правила дистанционной продажи).</Notice>}
      <form action={save} className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4 flex flex-col gap-3">
          <h2 className="h2">Магазин</h2>
          <label><span className="label">Название</span><input name="shopName" className="field" defaultValue={s.shopName} /></label>
          <label><span className="label">Населённый пункт (в шапке)</span><input name="city" className="field" defaultValue={s.city} /></label>
          <label><span className="label">Адрес</span><input name="address" className="field" defaultValue={s.address} /></label>
          <label><span className="label">Телефон для покупателей</span><input name="phone" className="field" defaultValue={s.phone} placeholder="ТРЕБУЕТ ЗАПОЛНЕНИЯ" /></label>
          <label><span className="label">Режим работы</span><input name="workingHours" className="field" defaultValue={s.workingHours} /></label>
          <h2 className="h2 pt-2">Заказы</h2>
          <label><span className="label">Резерв готового букета на время оплаты, мин</span><input name="reservationMinutes" className="field" inputMode="numeric" defaultValue={s.reservationMinutes} /></label>
          <label><span className="label">Срок оплаты после подтверждения, ч</span><input name="approvedPaymentHours" className="field" inputMode="numeric" defaultValue={s.approvedPaymentHours} /></label>
          <label><span className="label">Типовой букет, который сейчас нельзя собрать</span>
            <select name="behavior" className="field" defaultValue={s.unavailableRecipeBehavior}><option value="SHOW_DISABLED">Показывать как недоступный</option><option value="HIDE">Скрывать из каталога</option></select>
          </label>
          <h2 className="h2 pt-2">Реквизиты</h2>
          <label><span className="label">Юр. лицо / ИП</span><input name="legalName" className="field" defaultValue={s.legalName} placeholder="ТРЕБУЕТ ЗАПОЛНЕНИЯ" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label><span className="label">ИНН</span><input name="legalInn" className="field" defaultValue={s.legalInn} /></label>
            <label><span className="label">ОГРН/ОГРНИП</span><input name="legalOgrn" className="field" defaultValue={s.legalOgrn} /></label>
          </div>
        </section>
        <section className="card p-4 flex flex-col gap-3">
          <h2 className="h2">Документы для покупателей</h2>
          <label><span className="label">Политика обработки персональных данных</span><textarea name="privacy" className="field" rows={8} defaultValue={s.privacyPolicyText} /></label>
          <label><span className="label">Публичная оферта</span><textarea name="offer" className="field" rows={8} defaultValue={s.offerText} /></label>
          <label><span className="label">Правила отмены и возврата</span><textarea name="returns" className="field" rows={8} defaultValue={s.returnPolicyText} /></label>
        </section>
        <button className="btn-primary lg:col-span-2">Сохранить</button>
      </form>
    </>
  );
}
