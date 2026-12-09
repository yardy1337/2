export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const err = typeof sp.err === "string" ? sp.err : null;
  if (!ok && !err) return null;
  return (
    <div role="status" className={`rounded-xl border px-4 py-3 text-sm ${err ? "bg-danger/5 border-danger/30 text-danger" : "bg-sage/10 border-sage/30"}`}>
      {err ?? ok}
    </div>
  );
}

export type SP = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? undefined;
