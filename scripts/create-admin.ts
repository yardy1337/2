/**
 * Создание/сброс учётной записи владельца.
 *   ADMIN_LOGIN=owner ADMIN_INITIAL_PASSWORD='...' npm run create-admin
 * Если пользователь существует — пароль заменяется, все его сессии завершаются.
 */
import "dotenv/config";
import { prisma } from "../src/server/db";
import { hashPassword, passwordProblem } from "../src/server/auth/password";

async function main() {
  const login = (process.env.ADMIN_LOGIN ?? "").trim().toLowerCase();
  const pw = process.env.ADMIN_INITIAL_PASSWORD ?? "";
  if (!login || login.includes("требует")) throw new Error("Задайте ADMIN_LOGIN");
  const prob = passwordProblem(pw);
  if (prob) throw new Error(`ADMIN_INITIAL_PASSWORD: ${prob}`);
  const passwordHash = await hashPassword(pw);
  const u = await prisma.user.upsert({
    where: { login },
    create: { login, name: "Владелец", role: "ADMIN", passwordHash },
    update: { passwordHash, role: "ADMIN", status: "ACTIVE" },
  });
  await prisma.session.deleteMany({ where: { userId: u.id } });
  console.log(`Администратор «${login}» готов. Удалите ADMIN_INITIAL_PASSWORD из окружения.`);
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e.message ?? e); await prisma.$disconnect(); process.exit(1); });
