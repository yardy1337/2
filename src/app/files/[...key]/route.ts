import { getStorage, verifyPrivateSignature } from "@/server/storage";
import { getStaff } from "@/server/auth/session";

export async function GET(req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const key = (await ctx.params).key.join("/");
  if (!/^(public|private)\/[a-z0-9/_-]+\.webp$/i.test(key)) return new Response("Not found", { status: 404 });
  if (key.startsWith("private/")) {
    const u = new URL(req.url);
    const ok = verifyPrivateSignature(key, u.searchParams.get("exp"), u.searchParams.get("sig")) || !!(await getStaff());
    if (!ok) return new Response("Forbidden", { status: 403 });
  }
  const data = await getStorage().get(key);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": key.startsWith("public/") ? "public, max-age=31536000, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
