import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { getTestProvider, testPaymentsAllowed } from "@/server/payments";
import { handleWebhook } from "@/server/payments/service";
import { formatRub } from "@/lib/money";

export const metadata = { title: "ТЕСТОВАЯ ОПЛАТА", robots: { index: false } };

/** Имитация страницы платёжного провайдера. ДЕНЬГИ НЕ СПИСЫВАЮТСЯ. */
export default async function TestPayment({ params }: { params: Promise<{ id: string }> }) {
  if (!testPaymentsAllowed()) notFound();
  const { id } = await params;
  const p = await prisma.testProviderPayment.findUnique({ where: { id } });
  if (!p) notFound();

  async function act(formData: FormData) {
    "use server";
    const outcome = formData.get("outcome") === "succeeded" ? "succeeded" : "canceled";
    const provider = getTestProvider();
    const { body, signature } = await provider.simulate(id, outcome);
    // Уведомление проходит тот же путь, что и настоящий webhook (подпись, идемпотентность, повторный запрос статуса)
    await handleWebhook("test", body, new Headers({ "x-test-signature": signature }), null);
    redirect("/order/return");
  }

  return (
    <div className="max-w-md mx-auto flex flex-col gap-5">
      <div className="rounded-2xl border-2 border-dashed border-warn bg-warn/10 p-4 text-center">
        <p className="font-bold text-warn text-lg">ТЕСТОВАЯ ОПЛАТА</p>
        <p className="text-sm">Это имитация платёжного сервиса для проверки магазина. Деньги не списываются, карта не нужна.</p>
      </div>
      <div className="card p-5 flex flex-col gap-2">
        <p className="muted text-sm">{p.description}</p>
        <p className="text-3xl font-semibold tabular-nums">{formatRub(p.amountKop)}</p>
        <p className="text-sm">Статус: {p.status === "pending" ? "ожидает оплаты" : p.status === "succeeded" ? "оплачен" : "отменён"}</p>
      </div>
      {p.status === "pending" ? (
        <form action={act} className="grid gap-2">
          <button name="outcome" value="succeeded" className="btn-primary">Имитировать успешную оплату</button>
          <button name="outcome" value="canceled" className="btn-secondary">Имитировать отказ банка</button>
        </form>
      ) : (
        <Link href="/order/return" className="btn-primary">Вернуться в магазин</Link>
      )}
    </div>
  );
}
