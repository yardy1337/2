/* Знак лавки: аленький цветочек (купавка) в кокошнике. Полные версии логотипа — public/brand/logo-*.svg */
export function Mark({ size = 28, className = "" }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/mark-simple.svg" alt="" width={size} height={Math.round((size * 134) / 108)} className={className} aria-hidden />;
}

export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-[family-name:var(--font-caps)] tracking-[0.14em] uppercase gold-text ${className}`}>Настенька</span>;
}
