"use client";

import { useEffect } from "react";

/* Плавное появление блоков с атрибутом data-rv, когда они доходят до экрана.
   Без JS и при «уменьшении движения» всё видно сразу: прятать блоки начинаем только здесь,
   и только те, что ниже первого экрана, — поэтому ничего не мигает. */
export function Reveal() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    const seen = new WeakSet<Element>();
    const scan = () => {
      const vh = window.innerHeight;
      document.querySelectorAll("[data-rv]:not(.in)").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        // Уже на экране при загрузке — показываем как есть, без анимации.
        if (!root.classList.contains("rv-on") && el.getBoundingClientRect().top < vh) el.classList.add("in");
        else io.observe(el);
      });
    };
    scan();
    root.classList.add("rv-on");
    let raf = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(scan);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      cancelAnimationFrame(raf);
      root.classList.remove("rv-on");
    };
  }, []);
  return null;
}
