/** Деньги — целые копейки. Никаких float в денежной логике. */
export type Kop = number;

export function assertKop(v: number, name = "сумма"): Kop {
  if (!Number.isSafeInteger(v)) throw new Error(`${name}: ожидалось целое число копеек, получено ${v}`);
  return v;
}

/** Рубли (целые или с копейками строкой "123.45") → копейки, без float. */
export function rubToKop(input: string | number): Kop {
  const s = String(input).trim().replace(/\s/g, "").replace(",", ".");
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Неверная сумма: ${input}`);
  const kop = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
  return assertKop(kop);
}

export function kopToRubString(kop: Kop): string {
  const neg = kop < 0;
  const a = Math.abs(kop);
  const rub = Math.trunc(a / 100);
  const k = a % 100;
  return (neg ? "-" : "") + String(rub) + (k ? "." + String(k).padStart(2, "0") : "");
}

/** 265000 → "2 650 ₽"; 123456 → "1 234,56 ₽" */
export function formatRub(kop: Kop): string {
  const neg = kop < 0;
  const a = Math.abs(kop);
  const rub = Math.trunc(a / 100);
  const k = a % 100;
  const grouped = String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (neg ? "−" : "") + grouped + (k ? "," + String(k).padStart(2, "0") : "") + " ₽";
}

/** Процент от суммы, округление вниз до копейки (детерминированно). */
export function percentOf(kop: Kop, percent: number): Kop {
  return Math.floor((kop * percent) / 100);
}

/** Распределить сумма по весам пропорционально; остаток копеек — на последний ненулевой вес. */
export function allocate(total: Kop, weights: Kop[]): Kop[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0 || total === 0) return weights.map(() => 0);
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  let rest = total - parts.reduce((a, b) => a + b, 0);
  for (let i = weights.length - 1; i >= 0 && rest > 0; i--) {
    if (weights[i] > 0) {
      const room = weights[i] - parts[i];
      const add = Math.min(room, rest);
      parts[i] += add;
      rest -= add;
    }
  }
  return parts;
}

/** "2650.00" — формат сумм для API провайдеров (без float). */
export function kopToDecimalString(kop: Kop): string {
  assertKop(kop);
  return `${Math.trunc(kop / 100)}.${String(kop % 100).padStart(2, "0")}`;
}
