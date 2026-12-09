/**
 * Разбор строки подбора букета: «Маме на юбилей, до 3 000 ₽».
 * Возвращает основы слов для поиска (грубое отсечение окончаний) и бюджет.
 */
const STOP = new Set(["для", "на", "до", "от", "и", "в", "с", "к", "по", "из", "за", "мне", "нам", "без", "очень", "что", "нибудь", "руб", "рублей", "₽"]);

export function parseQuery(raw: string): { stems: string[]; maxRub?: number } {
  const text = raw.toLowerCase().replace(/ё/g, "е").slice(0, 200);
  let maxRub: number | undefined;
  const m = text.match(/до\s*(\d[\d\s]{1,8})/);
  if (m) {
    const n = Number(m[1].replace(/\s/g, ""));
    if (Number.isFinite(n) && n > 0) maxRub = n;
  }
  const words = text.replace(/до\s*\d[\d\s]*/g, " ").split(/[^a-zа-я0-9]+/i).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
  const stems = [...new Set(words.map((w) => (w.length > 4 ? w.slice(0, w.length - 2) : w.slice(0, Math.max(3, w.length - 1)))))].slice(0, 5);
  return { stems, maxRub };
}
