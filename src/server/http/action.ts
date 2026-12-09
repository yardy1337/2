import "server-only";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { zodMessage } from "@/lib/validation";

function withParam(path: string, k: string, v: string) {
  const u = new URL(path, "http://x");
  u.searchParams.delete("ok");
  u.searchParams.delete("err");
  u.searchParams.set(k, v);
  return u.pathname + u.search;
}

/** Обёртка серверного действия админки: ошибки — человеческим языком через ?err=, успех — ?ok=. */
export async function act(back: string, fn: () => Promise<string | void>): Promise<never> {
  let msg: string | void;
  try {
    msg = await fn();
  } catch (e) {
    const m = e instanceof AppError ? e.message : e instanceof ZodError ? zodMessage(e) : (console.error(e), "Не получилось сохранить. Попробуйте ещё раз.");
    redirect(withParam(back, "err", m));
  }
  redirect(withParam(back, "ok", msg || "Сохранено"));
}

export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
export const int = (fd: FormData, k: string, def = 0) => {
  const v = str(fd, k);
  if (!v) return def;
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new AppError("BAD_NUMBER", "Введите целое число");
  return n;
};
/** Рубли из формы ("1 250,50") → копейки, без float */
export const kop = (fd: FormData, k: string, def = 0) => {
  const v = str(fd, k).replace(/\s/g, "").replace(",", ".");
  if (!v) return def;
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(v);
  if (!m) throw new AppError("BAD_MONEY", "Неверная сумма — пример: 1250 или 1250,50");
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
};
export const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true" || fd.get(k) === "1";
