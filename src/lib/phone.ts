/** Нормализация российского номера в формат +7XXXXXXXXXX. null — номер неверный. */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.length === 11 && (d.startsWith("8") || d.startsWith("7"))) d = "7" + d.slice(1);
  else if (d.length === 10) d = "7" + d;
  else return null;
  return "+" + d;
}

export function formatPhone(p: string): string {
  const d = p.replace(/\D/g, "");
  if (d.length !== 11) return p;
  return `+7 ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9, 11)}`;
}

export function maskPhone(p: string): string {
  const d = p.replace(/\D/g, "");
  if (d.length !== 11) return "***";
  return `+7 *** ***-${d.slice(7, 9)}-${d.slice(9, 11)}`;
}

export function maskText(s: string, keep = 6): string {
  if (s.length <= keep) return s.slice(0, 1) + "…";
  return s.slice(0, keep) + "… (скрыто)";
}
