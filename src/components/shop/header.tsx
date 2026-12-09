"use client";
import Link from "next/link";
import { useCart } from "./cart-store";

export function CartButton() {
  const items = useCart();
  const n = items.reduce((s, i) => s + i.quantity, 0);
  return (
    <Link href="/cart" className="relative btn-sm btn !px-4 border border-linen hover:border-gold/60" aria-label={`Корзина, товаров: ${n}`}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M6 7h12l-1 13H7L6 7Z" /><path d="M9 7a3 3 0 0 1 6 0" /></svg>
      <span className="hidden sm:inline">Корзина</span>
      {n > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-accent text-white text-xs flex items-center justify-center tabular-nums">{n}</span>}
    </Link>
  );
}
