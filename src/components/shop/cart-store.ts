"use client";
import { useSyncExternalStore } from "react";

export interface CartItem {
  productId: string;
  quantity: number;
  selection: Record<string, string>;
  name: string;
  imageKey: string | null;
}

const KEY = "nastenka.cart.v1";
const ORDERS_KEY = "nastenka.orders.v1";
const listeners = new Set<() => void>();
let cache: CartItem[] | null = null;

function read(): CartItem[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    cache = Array.isArray(v) ? v : [];
  } catch {
    cache = [];
  }
  return cache!;
}

function write(items: CartItem[]) {
  cache = items;
  localStorage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      cache = null;
      listeners.forEach((l) => l());
    }
  });
}

const noop = () => () => {};
/** true только в браузере после гидратации — для чтения localStorage без setState в эффекте. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

const EMPTY: CartItem[] = [];
export function useCart(): CartItem[] {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    read,
    () => EMPTY,
  );
}

function sameLine(a: CartItem, b: Pick<CartItem, "productId" | "selection">) {
  return a.productId === b.productId && JSON.stringify(a.selection) === JSON.stringify(b.selection);
}

export const cart = {
  add(item: CartItem) {
    const items = [...read()];
    const ex = items.findIndex((i) => sameLine(i, item));
    if (ex >= 0) items[ex] = { ...items[ex], quantity: Math.min(20, items[ex].quantity + item.quantity) };
    else items.push(item);
    write(items);
  },
  setQty(index: number, quantity: number) {
    const items = [...read()];
    if (!items[index]) return;
    if (quantity <= 0) items.splice(index, 1);
    else items[index] = { ...items[index], quantity: Math.min(20, quantity) };
    write(items);
  },
  remove(index: number) {
    const items = [...read()];
    items.splice(index, 1);
    write(items);
  },
  clear() {
    write([]);
  },
};

export interface SavedOrder {
  token: string;
  number: string;
  createdAt: string;
}

export const myOrders = {
  list(): SavedOrder[] {
    try {
      const v = JSON.parse(localStorage.getItem(ORDERS_KEY) || "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  },
  add(o: SavedOrder) {
    const list = myOrders.list().filter((x) => x.token !== o.token);
    list.unshift(o);
    localStorage.setItem(ORDERS_KEY, JSON.stringify(list.slice(0, 30)));
  },
  setPaying(token: string) {
    sessionStorage.setItem("nastenka.paying", token);
    localStorage.setItem("nastenka.paying", token);
  },
  paying(): string | null {
    return sessionStorage.getItem("nastenka.paying") ?? localStorage.getItem("nastenka.paying");
  },
};

/** Ключ идемпотентности для оформления: один на попытку, переживает обрыв связи. */
export function newIdempotencyKey(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(rest.headers ?? {}) },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new Error("Нет связи с интернетом. Проверьте подключение и попробуйте снова — данные формы сохранены.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? "Что-то пошло не так. Попробуйте ещё раз.");
  return data as T;
}
