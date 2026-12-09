import "server-only";
import { hmac, safeEqual } from "@/lib/tokens";
import { prisma } from "../db";
import { sessionSecret } from "@/server/env";

const API = "https://api.telegram.org";

async function send(chatId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN не задан");
  const r = await fetch(`${API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Telegram HTTP ${r.status}`);
}

/**
 * Рассылка уведомлений сотрудникам в Telegram. Только привязанным активным сотрудникам (ТЗ §13).
 * Персональные данные покупателя в Telegram не отправляются — только номер заказа и событие.
 */
export async function deliverTelegram() {
  if (!process.env.TELEGRAM_BOT_TOKEN) return { skipped: true };
  const pending = await prisma.notificationDelivery.findMany({
    where: { channel: "TELEGRAM", status: "PENDING", attempts: { lt: 5 } },
    include: { notification: true },
    take: 50,
    orderBy: { id: "asc" },
  });
  const links = await prisma.staffTelegramLink.findMany({ where: { user: { status: "ACTIVE" } } });
  let sent = 0;
  for (const d of pending) {
    try {
      const url = d.notification.orderId ? `\n${process.env.APP_URL}/admin/orders/${d.notification.orderId}` : "";
      for (const l of links) await send(l.chatId, `🌸 ${d.notification.title}${url}`);
      await prisma.notificationDelivery.update({ where: { id: d.id }, data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 } } });
      sent++;
    } catch (e) {
      await prisma.notificationDelivery.update({
        where: { id: d.id },
        data: { attempts: { increment: 1 }, lastError: String(e).slice(0, 300), status: d.attempts + 1 >= 5 ? "FAILED" : "PENDING" },
      });
    }
  }
  return { sent, pending: pending.length };
}

/** Код привязки, который сотрудник отправляет боту: /start <код>. */
export function telegramLinkCode(userId: string) {
  return `${userId}_${hmac(sessionSecret(), "tg-link:" + userId).slice(0, 16)}`;
}

export async function handleTelegramUpdate(update: { message?: { chat?: { id?: number }; text?: string } }) {
  const text = update.message?.text ?? "";
  const chatId = update.message?.chat?.id;
  const m = /^\/start\s+([a-z0-9]+)_([a-f0-9]{16})$/i.exec(text.trim());
  if (!m || !chatId) return;
  const [, userId, sig] = m;
  if (!safeEqual(sig, hmac(sessionSecret(), "tg-link:" + userId).slice(0, 16))) return;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== "ACTIVE") return;
  await prisma.staffTelegramLink.upsert({ where: { userId }, create: { userId, chatId: String(chatId) }, update: { chatId: String(chatId) } });
  await send(String(chatId), `Готово, ${user.name}! Уведомления о заказах будут приходить сюда.`);
}
