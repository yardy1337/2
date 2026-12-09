"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const EXAMPLES = ["Маме на юбилей, до 3 000 ₽", "Любимой, розы", "Пионы просто так", "Тюльпаны на 8 Марта"];
const CHIPS: [string, string][] = [
  ["Маме", "/catalog?purpose=день матери"],
  ["На день рождения", "/catalog?purpose=день рождения"],
  ["На свадьбу", "/catalog?purpose=свадьба"],
  ["Без повода", "/catalog?purpose=без повода"],
];

/** Строка подбора: печатает примеры запросов, по отправке ведёт в каталог с поиском. */
export function HeroAsk() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [ph, setPh] = useState(EXAMPLES[0]);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let ei = 0, ci = 0, del = false, t: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (document.activeElement === ref.current || ref.current?.value) { t = setTimeout(tick, 900); return; }
      const s = EXAMPLES[ei];
      setPh(s.slice(0, ci) + "▍");
      if (!del) { ci++; if (ci > s.length) { del = true; t = setTimeout(tick, 1700); return; } }
      else { ci--; if (ci < 0) { del = false; ci = 0; ei = (ei + 1) % EXAMPLES.length; } }
      t = setTimeout(tick, del ? 24 : 58);
    };
    t = setTimeout(tick, 900);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="max-w-[560px]">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const v = q.trim();
          router.push(v ? `/catalog?q=${encodeURIComponent(v)}` : "/catalog");
        }}
        className="flex items-center gap-2 rounded-full border border-linen bg-[rgb(20_16_14/0.94)] pl-5 pr-1.5 py-1.5 shadow-[0_20px_60px_-24px_rgb(179_18_31/0.5)] focus-within:border-gold-2/60 transition-colors"
      >
        <input
          ref={ref}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={ph}
          aria-label="Кому и по какому поводу"
          enterKeyHint="search"
          className="flex-1 min-w-0 bg-transparent outline-none text-[16px] text-ink placeholder:text-ink/40"
        />
        <button className="shine [--shine:rgb(201_165_90/0.55)] shrink-0 rounded-full bg-ink text-lac font-semibold px-5 h-11 text-[15px]">Подобрать</button>
      </form>
      <div className="flex flex-wrap gap-2 mt-3.5">
        {CHIPS.map(([t, h]) => (
          <a key={t} href={h} className="rounded-full border border-ink/15 px-3.5 py-2 text-[14px] text-ink/80 hover:border-gold hover:text-gold-2 transition-colors">{t}</a>
        ))}
      </div>
    </div>
  );
}
