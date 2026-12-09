import { prisma } from "@/server/db";
import { requireStaff, requireStaffPage } from "@/server/auth/session";
import { act, bool, int, str } from "@/server/http/action";
import { AppError } from "@/lib/errors";
import { Flash, type SP } from "@/components/admin/flash";

export const metadata = { title: "Категории" };
const B = "/admin/categories";

async function save(id: string | null, fd: FormData) {
  "use server";
  await act(B, async () => {
    await requireStaff("ADMIN");
    const name = str(fd, "name");
    const slug = str(fd, "slug");
    if (!name || !/^[a-z0-9-]{2,40}$/.test(slug)) throw new AppError("BAD", "Название и адрес (латиница, цифры, дефис) обязательны");
    const data = { name, slug, sortOrder: int(fd, "sortOrder"), isActive: bool(fd, "isActive") };
    try {
      if (id) await prisma.catalogCategory.update({ where: { id }, data });
      else await prisma.catalogCategory.create({ data });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new AppError("TAKEN", "Такой адрес уже занят");
      throw e;
    }
    return "Категория сохранена";
  });
}

type Cat = Awaited<ReturnType<typeof loadCats>>[number];
const loadCats = () => prisma.catalogCategory.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { products: true } } } });

function Row({ c, nextOrder }: { c?: Cat; nextOrder: number }) {
  return (
    <form action={save.bind(null, c?.id ?? null)} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_80px_auto_auto] gap-2 items-center">
      <input name="name" className="field" defaultValue={c?.name} placeholder="Название" />
      <input name="slug" className="field" defaultValue={c?.slug} placeholder="adres-latinicey" />
      <input name="sortOrder" className="field" inputMode="numeric" defaultValue={c?.sortOrder ?? nextOrder} aria-label="Порядок" />
      <label className="flex gap-2 items-center text-sm"><input type="checkbox" name="isActive" defaultChecked={c?.isActive ?? true} className="size-4" /> активна{c ? ` · ${c._count.products} тов.` : ""}</label>
      <button className="btn-secondary btn-sm">{c ? "Сохранить" : "Добавить"}</button>
    </form>
  );
}

export default async function Categories({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("ADMIN");
  const sp = await searchParams;
  const cats = await loadCats();
  return (
    <>
      <Flash sp={sp} />
      <h1 className="h1">Категории</h1>
      <div className="card p-4 flex flex-col gap-2">
        {cats.map((c) => <Row key={c.id} c={c} nextOrder={cats.length} />)}
        <hr className="border-linen my-2" />
        <Row nextOrder={cats.length} />
      </div>
    </>
  );
}
