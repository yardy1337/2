import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex-1 flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <p className="h1">Страница не найдена</p>
        <p className="muted mt-2">Возможно, ссылка устарела или в ней опечатка.</p>
        <Link href="/" className="btn-primary mt-5">На главную</Link>
      </div>
    </main>
  );
}
