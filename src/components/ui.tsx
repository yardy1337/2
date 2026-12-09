import { formatRub } from "@/lib/money";
import { imageUrl } from "@/lib/images";

export function Price({ kop, className = "" }: { kop: number | null | undefined; className?: string }) {
  if (kop == null) return <span className={className}>Цена после согласования</span>;
  return <span className={"tabular-nums " + className}>{formatRub(kop)}</span>;
}

const TONES = {
  green: "bg-sage/15 text-sage",
  amber: "bg-warn/15 text-warn",
  gray: "bg-sand text-ink-soft",
  red: "bg-danger/10 text-danger",
  accent: "bg-accent/10 text-accent",
} as const;

export function Badge({ tone = "gray", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={`chip ${TONES[tone]}`}>{children}</span>;
}

export function ProductImage({ k, alt, className = "" }: { k: string | null | undefined; alt: string; className?: string }) {
  const src = imageUrl(k);
  if (!src) {
    return <div className={`bg-sand flex items-center justify-center text-stone text-sm ${className}`}>Фото скоро будет</div>;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={`object-cover bg-sand ${className}`} />;
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="card p-8 text-center">
      <p className="text-lg font-medium">{title}</p>
      {text && <p className="muted mt-2">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "gray", children }: { tone?: "gray" | "amber" | "red" | "green"; children: React.ReactNode }) {
  const t = { gray: "bg-sand border-linen", amber: "bg-warn/10 border-warn/30", red: "bg-danger/5 border-danger/30 text-danger", green: "bg-sage/10 border-sage/30" }[tone];
  return <div className={`rounded-xl border px-4 py-3 text-sm ${t}`}>{children}</div>;
}

export function DemoMark() {
  return <span className="chip bg-warn/15 text-warn">ТЕСТ</span>;
}
