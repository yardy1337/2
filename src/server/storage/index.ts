import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { AppError } from "@/lib/errors";
import { hmac, randomToken, safeEqual } from "@/lib/tokens";
import { sessionSecret } from "@/server/env";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(["jpeg", "png", "webp", "heif"]);

export interface Storage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
}

class LocalDiskStorage implements Storage {
  constructor(private root: string) {}
  private resolve(key: string) {
    if (!/^(public|private)\/[a-z0-9/_-]+\.webp$/i.test(key)) throw new Error("Недопустимый ключ файла");
    const p = path.resolve(this.root, key);
    if (!p.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Недопустимый путь");
    return p;
  }
  async put(key: string, data: Buffer) {
    const p = this.resolve(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, data);
  }
  async get(key: string) {
    try {
      return await readFile(this.resolve(key));
    } catch {
      return null;
    }
  }
}

class S3Storage implements Storage {
  private clientP = import("@aws-sdk/client-s3").then(
    ({ S3Client }) =>
      new S3Client({
        endpoint: process.env.S3_ENDPOINT,
        region: process.env.S3_REGION || "ru-central1",
        credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
        forcePathStyle: true,
      }),
  );
  private bucket(key: string) {
    return key.startsWith("public/") ? process.env.S3_BUCKET_PUBLIC! : process.env.S3_BUCKET_PRIVATE!;
  }
  async put(key: string, data: Buffer, contentType: string) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.clientP).send(new PutObjectCommand({ Bucket: this.bucket(key), Key: key, Body: data, ContentType: contentType, CacheControl: key.startsWith("public/") ? "public, max-age=31536000, immutable" : "private, no-store" }));
  }
  async get(key: string) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    try {
      const r = await (await this.clientP).send(new GetObjectCommand({ Bucket: this.bucket(key), Key: key }));
      return Buffer.from(await r.Body!.transformToByteArray());
    } catch {
      return null;
    }
  }
}

let storage: Storage | null = null;
export function getStorage(): Storage {
  if (!storage) {
    storage = process.env.STORAGE_DRIVER === "s3" ? new S3Storage() : new LocalDiskStorage(path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_LOCAL_DIR || "./var/uploads"));
  }
  return storage;
}

/**
 * Приём фото: размер ≤10 МБ, тип определяется по содержимому (не по расширению),
 * перекодирование в WebP ≤1600px, метаданные (EXIF, геометки) удаляются.
 */
export async function saveImage(file: File, visibility: "public" | "private", folder: string): Promise<{ key: string; width: number; height: number }> {
  if (file.size === 0) throw new AppError("EMPTY_FILE", "Файл пустой");
  if (file.size > MAX_BYTES) throw new AppError("FILE_TOO_BIG", "Фото больше 10 МБ — уменьшите его");
  const input = Buffer.from(await file.arrayBuffer());
  let meta;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new AppError("BAD_IMAGE", "Это не похоже на фотографию. Подойдут JPEG, PNG, WebP или HEIC");
  }
  if (!meta.format || !ALLOWED.has(meta.format)) throw new AppError("BAD_IMAGE", "Подойдут только фото JPEG, PNG, WebP или HEIC");
  if ((meta.width ?? 0) * (meta.height ?? 0) > 60_000_000) throw new AppError("BAD_IMAGE", "Слишком большое разрешение фото");
  const { data, info } = await sharp(input).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  const key = `${visibility}/${folder}/${Date.now().toString(36)}-${randomToken(9).replace(/[^a-z0-9]/gi, "x").toLowerCase()}.webp`;
  await getStorage().put(key, data, "image/webp");
  return { key, width: info.width, height: info.height };
}

/** Подписанная ссылка на приватный файл (референсы покупателей), срок — 15 минут. */
export function signPrivateKey(key: string, ttlSec = 900) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return `/files/${key}?exp=${exp}&sig=${hmac(sessionSecret(), `file:${key}:${exp}`)}`;
}

export function verifyPrivateSignature(key: string, exp: string | null, sig: string | null) {
  if (!exp || !sig) return false;
  if (Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, hmac(sessionSecret(), `file:${key}:${exp}`));
}
