"use client";

import { useEffect } from "react";

/* Шапка над первым экраном главной прозрачная (CSS: html:has([data-hero])), а при прокрутке
   становится тёмной. Здесь только флаг data-solid — один слушатель прокрутки, без перерисовок React. */
export function HeaderScroll() {
  useEffect(() => {
    const h = document.getElementById("site-header");
    if (!h) return;
    let raf = 0;
    const upd = () => {
      raf = 0;
      const solid = window.scrollY > 24;
      if (solid !== h.hasAttribute("data-solid")) h.toggleAttribute("data-solid", solid);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(upd); };
    upd();
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, []);
  return null;
}
