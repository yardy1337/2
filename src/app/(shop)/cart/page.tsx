import { CartView } from "@/components/shop/cart-view";
import { prisma } from "@/server/db";

export const metadata = { title: "Корзина" };

export default async function CartPage() {
  const now = new Date();
  const promos = await prisma.promotion.findMany({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } },
    include: { targetProduct: { include: { images: { where: { isMain: true }, take: 1 } } } },
  });
  const sugg = Object.fromEntries(
    promos.map((p) => [p.targetProductId, { name: p.targetProduct.name, priceKop: p.targetProduct.basePriceKop, imageKey: p.targetProduct.images[0]?.storageKey ?? null }]),
  );
  return (
    <div className="flex flex-col gap-5">
      <h1 className="h1">Корзина</h1>
      <CartView suggestionsCatalog={sugg} />
    </div>
  );
}
