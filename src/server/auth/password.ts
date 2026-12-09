import "server-only";
import { hash, verify } from "@node-rs/argon2";

// argon2id, параметры OWASP (m=19 MiB, t=2, p=1)
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export function hashPassword(pw: string) {
  return hash(pw, OPTS);
}

export async function verifyPassword(hashStr: string, pw: string) {
  try {
    return await verify(hashStr, pw);
  } catch {
    return false;
  }
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return "Пароль должен быть не короче 10 символов";
  if (pw.length > 200) return "Слишком длинный пароль";
  return null;
}
