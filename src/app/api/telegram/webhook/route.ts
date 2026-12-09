import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/tokens";
import { handleTelegramUpdate } from "@/server/notifications/telegram";

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !safeEqual(got, secret)) return NextResponse.json({ ok: false }, { status: 403 });
  try {
    await handleTelegramUpdate(await req.json());
  } catch (e) {
    console.error("telegram webhook", e);
  }
  return NextResponse.json({ ok: true });
}
