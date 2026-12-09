import { NextResponse } from "next/server";
import { clientIp } from "@/server/http/api";
import { handleWebhook } from "@/server/payments/service";

/** Уведомления платёжного провайдера. Origin не проверяется (сервер-сервер), подлинность — в провайдере. */
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  if (!/^[a-z]{2,20}$/.test(provider)) return NextResponse.json({ error: "unknown provider" }, { status: 404 });
  const raw = await req.text();
  if (raw.length > 256 * 1024) return NextResponse.json({ error: "too large" }, { status: 413 });
  try {
    const r = await handleWebhook(provider, raw, req.headers, clientIp(req));
    return NextResponse.json({ result: r.result }, { status: r.status });
  } catch (e) {
    console.error("webhook error", e);
    // 500 → провайдер повторит уведомление позже
    return NextResponse.json({ error: "temporary" }, { status: 500 });
  }
}
