import Link from "next/link";
import { prisma } from "@/server/db";
import { requireStaffPage } from "@/server/auth/session";
import { formatRub } from "@/lib/money";
import { Flash, one, type SP } from "@/components/admin/flash";
import { Badge, ProductImage } from "@/components/ui";
import { createProduct } from "./actions";

export const metadata = { title: "Каталог" };
const TYPES = { STANDARD: "Типовые букеты (рецептуры)", READY: "Готовые букеты", ADDON: "Подарки и доп. товары" } as const;

export default async function Products({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("ADMIN");
  const sp = await searchParams;
  const type = (one(sp.type) as keyof typeof TYPES) ?? "STANDARD";
  const showArchived = one(sp.archived) === "1";
  const items = await prisma.product.findMany({
    where: { type, ...(showArchived ? {} : { status: { not: "ARCHIVED" } }) },
    include: { images: { where: { isMain: true } }, ingredients: true },
    orderBy: { createdAt: "desc" },
  });
  return (
    <>
      <Flash sp={sp} />
      <div className="flex flex-wrap gap-2 items-center">
        <h1 className="h1 mr-auto">Каталог</h1>
        <Link href="/admin/categories" className="btn-secondary btn-sm">Категории</Link>
        <form action={createProduct}><input type="hidden" name="type" value={type} /><button className="btn-primary btn-sm">+ Новый товар</button></form>
      </div>
      <div className="flex gap-2 flex-wrap">
        {Object.entries(TYPES).map(([k, v]) => <Link key={k} href={`/admin/products?type=${k}`} className={`chip !text-sm !py-2 !px-3 ${type === k ? "bg-ink text-white" : "bg-sand"}`}>{v}</Link>)}
        <Link href={`/admin/products?type=${type}&archived=${showArchived ? 0 : 1}`} className="chip !text-sm !py-2 !px-3 border border-linen">{showArchived ? "Скрыть архив" : "Показать архив"}</Link>
      </div>
      <ul className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
        {items.map((p) => (
          <li key={p.id}>
            <Link href={`/admin/products/${p.id}`} className="card p-3 flex gap-3 hover:border-accent/50">
              <ProductImage k={p.images[0]?.storageKey} alt="" className="size-16 rounded-xl shrink-0" />
              <div className="min-w-0">
                <p className="font-medium truncate">{p.name}</p>
                <p className="text-sm muted">{p.type === "STANDARD" ? `${p.ingredients.length} вид(ов) цветов` : formatRub(p.basePriceKop ?? 0)}</p>
                <div className="flex gap-1 mt-1">
                  <Badge tone={p.status === "PUBLISHED" ? "green" : "gray"}>{{ PUBLISHED: "Опубликован", DRAFT: "Черновик", ARCHIVED: "Архив" }[p.status]}</Badge>
                  {p.isDemo && <Badge tone="amber">ТЕСТ</Badge>}
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
