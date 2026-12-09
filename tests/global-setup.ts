import "dotenv/config";
import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) return;
  if (!/test/.test(url)) throw new Error("DATABASE_URL_TEST должен указывать на тестовую БД (в имени должно быть 'test')");
  execSync("npx prisma migrate deploy", { stdio: "ignore", env: { ...process.env, DATABASE_URL: url } });
}
