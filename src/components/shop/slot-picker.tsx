"use client";
import { useEffect, useState } from "react";
import { api } from "./cart-store";

interface Slot { id: string; startTime: string; endTime: string; available: boolean; reason?: string; left: number; note: string | null }

export function DatePicker({ dates, value, onChange }: { dates: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="-mx-4 px-4 overflow-x-auto">
      <div className="flex gap-2 w-max">
        {dates.map((d) => (
          <button type="button" key={d.value} onClick={() => onChange(d.value)} aria-pressed={value === d.value}
            className={`rounded-xl border px-3 py-2 min-h-12 text-sm ${value === d.value ? "bg-ink text-white border-ink" : "bg-white border-linen"}`}>
            {d.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SlotPicker({ date, method, prep, value, onChange }: { date: string; method: "PICKUP" | "DELIVERY"; prep: number; value: string; onChange: (id: string) => void }) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!date) return;
    let off = false;
// eslint-disable-next-line react-hooks/set-state-in-effect -- сброс списка при смене даты перед запросом
    setSlots(null);
    api<{ slots: Slot[] }>(`/api/delivery/slots?date=${date}&method=${method}&prep=${prep}`)
      .then((r) => {
        if (off) return;
        setSlots(r.slots);
        setErr(null);
        if (value && !r.slots.some((s) => s.id === value && s.available)) onChange("");
      })
      .catch((e) => !off && setErr(e.message));
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, method, prep]);
  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!slots) return <p className="text-sm muted">Загружаем интервалы…</p>;
  if (!slots.length) return <p className="text-sm muted">На эту дату нет интервалов — выберите другой день.</p>;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {slots.map((s) => (
        <button type="button" key={s.id} disabled={!s.available} onClick={() => onChange(s.id)} aria-pressed={value === s.id}
          className={`rounded-xl border px-3 py-2 min-h-12 text-sm text-left ${value === s.id ? "bg-ink text-white border-ink" : "bg-white border-linen"} disabled:opacity-40`}>
          <span className="block font-medium">{s.startTime}–{s.endTime}</span>
          <span className="block text-xs opacity-80">{s.available ? (s.note ?? "Свободно") : s.reason}</span>
        </button>
      ))}
    </div>
  );
}
