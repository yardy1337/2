/** URL изображения по ключу хранилища (используется и на клиенте). */
export function imageUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  if (key.startsWith("static:")) return key.slice("static:".length);
  const base = process.env.NEXT_PUBLIC_IMAGES_BASE_URL;
  if (base && key.startsWith("public/")) return `${base.replace(/\/$/, "")}/${key}`;
  return `/files/${key}`;
}
