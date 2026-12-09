import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/tokens";
import { expireStale } from "@/server/payments/service";
import { generateSlots } from "@/server/delivery/slots";
import { deliverTelegram } from "@/server/notifications/telegram";

/** Служебные задачи. Вызывать раз в минуту: curl -X POST -H "Authorization: Bearer $CRON_SECRET" …/api/cron/minute */
export async function POST(req: Request, ctx: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  const weak = !secret || secret.length < 16 || (process.env.NODE_ENV === "production" && secret.includes("change-me"));
  if (weak || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { job } = await ctx.params;
  if (job === "minute") {
    const stale = await expireStale();
    const telegram = await deliverTelegram();
    return NextResponse.json({ stale, telegram });
  }
  if (job === "daily") return NextResponse.json({ slotsCreated: await generateSlots() });
  return NextResponse.json({ error: "unknown job" }, { status: 404 });
}
