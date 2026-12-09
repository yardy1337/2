import { handler } from "@/server/http/api";
import { listCatalog } from "@/server/catalog/catalog";

export const GET = handler(async (req: Request) => {
  const u = new URL(req.url).searchParams;
  const num = (k: string) => (u.get(k) ? Number(u.get(k)) : undefined);
  return {
    items: await listCatalog({
      category: u.get("category") ?? undefined,
      minKop: num("minKop"),
      maxKop: num("maxKop"),
      flower: u.get("flower") ?? undefined,
      purpose: u.get("purpose") ?? undefined,
      onlyAvailable: u.get("available") === "1",
    }),
  };
});
