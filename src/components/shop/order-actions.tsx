"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Notice } from "../ui";
import { api, myOrders } from "./cart-store";

export function SaveOrderLocally({ token, number }: { token: string; number: string }) {
  useEffect(() => {
    myOrders.add({ token, number, createdAt: new Date().toISOString() });
  }, [token, number]);
  return null;
}

/** Пока платёж обрабатывается — спрашиваем сервер (он сам сверяется с провайдером). */
export function PaymentPoller({ token, active }: { token: string; active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let n = 0;
    const tick = async () => {
      n++;
      try {
        await api("/api/order/sync", { method: "POST", json: { token } });
      } catch {}
      router.refresh();
    };
    tick();
    const t = setInterval(() => (n < 40 ? tick() : clearInterval(t)), 5000);
    return () => clearInterval(t);
  }, [token, active, router]);
  return null;
}

export function PayButton({ token, label }: { token: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button
        className="btn-primary w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            const r = await api<{ paymentUrl: string }>(`/api/order/${token}/pay`, { method: "POST", json: {} });
            myOrders.setPaying(token);
            window.location.href = r.paymentUrl;
          } catch (e) {
            setErr((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {busy ? "Переходим к оплате…" : label}
      </button>
      {err && <Notice tone="red">{err}</Notice>}
    </div>
  );
}

export function ProposalButtons({ token, proposalId }: { token: string; proposalId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [comment, setComment] = useState("");
  const act = async (action: "accept" | "decline") => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/order/${token}/proposal/${proposalId}/${action}`, { method: "POST", json: { comment } });
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-2">
      {!declining ? (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-primary" disabled={busy} onClick={() => act("accept")}>Согласен(на)</button>
          <button className="btn-secondary" disabled={busy} onClick={() => setDeclining(true)}>Не подходит</button>
        </div>
      ) : (
        <>
          <textarea className="field" rows={2} placeholder="Что вас не устраивает? (необязательно)" value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-secondary" disabled={busy} onClick={() => act("decline")}>Отправить</button>
            <button className="btn-ghost" onClick={() => setDeclining(false)}>Назад</button>
          </div>
        </>
      )}
      {err && <Notice tone="red">{err}</Notice>}
    </div>
  );
}

export function CancelButton({ token, paid }: { token: string; paid: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!open) return <button className="btn-ghost btn-sm text-danger" onClick={() => setOpen(true)}>{paid ? "Запросить отмену и возврат" : "Отменить заказ"}</button>;
  return (
    <div className="card p-4 flex flex-col gap-2">
      <p className="text-sm">{paid ? "Заказ оплачен. Мы получим запрос, свяжемся с вами и оформим возврат по правилам магазина." : "Заказ ещё не оплачен — его можно отменить сразу."}</p>
      <textarea className="field" rows={2} placeholder="Причина (необязательно)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-danger" disabled={busy} onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await api(`/api/order/${token}/cancel`, { method: "POST", json: { reason } });
            setOpen(false);
            router.refresh();
          } catch (e) {
            setErr((e as Error).message);
          }
          setBusy(false);
        }}>{paid ? "Отправить запрос" : "Отменить"}</button>
        <button className="btn-ghost" onClick={() => setOpen(false)}>Не отменять</button>
      </div>
      {err && <Notice tone="red">{err}</Notice>}
    </div>
  );
}

export function VerifyPhone({ token }: { token: string }) {
  const router = useRouter();
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="flex gap-2 items-start" onSubmit={async (e) => {
      e.preventDefault();
      setErr(null);
      try {
        await api(`/api/order/${token}/verify-phone`, { method: "POST", json: { last4: v } });
        router.refresh();
      } catch (e2) {
        setErr((e2 as Error).message);
      }
    }}>
      <div className="flex-1">
        <input className="field" inputMode="numeric" maxLength={4} placeholder="Последние 4 цифры телефона" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} aria-label="Последние 4 цифры телефона" />
        {err && <p className="text-xs text-danger mt-1">{err}</p>}
      </div>
      <button className="btn-secondary">Показать</button>
    </form>
  );
}
