import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { zodMessage } from "@/lib/validation";

export function clientIp(req: Request): string {
  return ipFromHeaders(req.headers);
}

export function ipFromHeaders(h: Headers): string {
  // За обратным прокси (deploy/Caddyfile) адрес клиента приходит в X-Real-IP — прокси перезаписывает его.
  // Первый элемент X-Forwarded-For задаёт сам клиент, ему доверять нельзя: берём последний (добавленный прокси).
  const real = h.get("x-real-ip")?.trim();
  if (real) return real;
  const xff = h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return xff?.at(-1) || "unknown";
}

/** CSRF: мутирующие запросы принимаются только со своего origin. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) {
    // Браузеры присылают Origin для POST; его отсутствие допустимо только для не-браузерных клиентов в dev
    if (process.env.NODE_ENV === "production") throw new AppError("BAD_ORIGIN", "Запрос отклонён", 403);
    return;
  }
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let ok = false;
  try {
    ok = new URL(origin).host === host;
  } catch {
    ok = false;
  }
  if (!ok) throw new AppError("BAD_ORIGIN", "Запрос отклонён", 403);
}

export function errorResponse(e: unknown) {
  if (e instanceof AppError) {
    return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json({ error: { code: "VALIDATION", message: zodMessage(e) } }, { status: 422 });
  }
  console.error(e);
  return NextResponse.json({ error: { code: "INTERNAL", message: "Что-то пошло не так. Попробуйте ещё раз через минуту." } }, { status: 500 });
}

export function handler<C>(fn: (req: Request, ctx: C) => Promise<Response | unknown>, opts: { mutating?: boolean } = {}) {
  return async (req: Request, ctx: C) => {
    try {
      if (opts.mutating ?? req.method !== "GET") assertSameOrigin(req);
      const r = await fn(req, ctx);
      return r instanceof Response ? r : NextResponse.json(r ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export async function readJson(req: Request, maxBytes = 64 * 1024): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new AppError("TOO_LARGE", "Слишком большой запрос", 413);
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("BAD_JSON", "Неверный формат запроса", 400);
  }
}
