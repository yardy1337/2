import { z } from "zod";
import { handler } from "@/server/http/api";
import { listSlots } from "@/server/delivery/slots";

const q = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), method: z.enum(["PICKUP", "DELIVERY"]), prep: z.coerce.number().int().min(0).max(10080).optional() });

export const GET = handler(async (req: Request) => {
  const p = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  return { slots: await listSlots(p.date, p.method, p.prep) };
});
