import "server-only";

/** Секрет подписи токенов. В production заглушки и короткие значения не принимаются. */
export function sessionSecret(): string {
  const s = process.env.SESSION_SECRET ?? "";
  if (s.length < 16) throw new Error("SESSION_SECRET не задан или слишком короткий");
  if (process.env.NODE_ENV === "production" && (s.length < 32 || s.includes("change-me"))) {
    throw new Error("SESSION_SECRET в production должен быть случайным, от 32 символов (openssl rand -base64 48)");
  }
  return s;
}
