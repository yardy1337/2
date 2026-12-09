/**
 * Фоновые задачи без HTTP: npm run cron -- minute | daily
 * minute — истечение резервов/неоплаченных заказов, отправка уведомлений в Telegram (раз в минуту);
 * daily  — генерация слотов доставки по шаблонам (раз в сутки).
 */
import "dotenv/config";
import { prisma } from "../src/server/db";
import { expireStale } from "../src/server/payments/service";
import { deliverTelegram } from "../src/server/notifications/telegram";
import { generateSlots } from "../src/server/delivery/slots";

async function main() {
  const job = process.argv[2] ?? "minute";
  if (job === "minute") {
    const r = await expireStale();
    await deliverTelegram();
    console.log("minute ok", r ?? "");
  } else if (job === "daily") {
    await generateSlots();
    console.log("daily ok");
  } else throw new Error(`Неизвестная задача: ${job}`);
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
