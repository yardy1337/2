/* «Живой» знак лавки: арка-кокошник прорисовывается золотой линией, аленький цветочек распускается.
   mode="once" — один раз при загрузке (шапка). mode="live" — когда знак попал в экран (внутри [data-rv]),
   а потом лепестки едва заметно покачиваются. Только transform/opacity/stroke — без перерисовок страницы.
   Статичная копия — public/brand/mark-simple.svg. */
export function LiveMark({ id, size = 28, mode = "once", className = "" }: { id: string; size?: number; mode?: "once" | "live"; className?: string }) {
  const g = `url(#${id}-g)`;
  const r = `url(#${id}-r)`;
  return (
    <svg viewBox="6 2 108 134" width={size} height={Math.round((size * 134) / 108)} className={`lm lm-${mode} ${className}`} aria-hidden>
      <defs>
        <linearGradient id={`${id}-g`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="120" y2="140">
          <stop offset="0" stopColor="#8A6A2B" /><stop offset=".38" stopColor="#EBD28F" /><stop offset=".62" stopColor="#B08938" /><stop offset=".85" stopColor="#F2DFA6" /><stop offset="1" stopColor="#9C7A35" />
        </linearGradient>
        <radialGradient id={`${id}-r`} cx=".45" cy=".35" r=".75">
          <stop offset="0" stopColor="#E8314B" /><stop offset=".55" stopColor="#B3121F" /><stop offset="1" stopColor="#6A0912" />
        </radialGradient>
      </defs>
      <path className="lm-arch" pathLength={1} d="M14 132 L14 92 C14 58 36 40 52 24 C56 20 59 14 60 6 C61 14 64 20 68 24 C84 40 106 58 106 92 L106 132" fill="none" stroke={g} strokeWidth="3.4" strokeLinejoin="round" />
      <path className="lm-base" d="M10 132 H110" stroke={g} strokeWidth="3.4" strokeLinecap="round" />
      <g className="lm-stem">
        <path d="M60 97 C 60 106 59 114 60 125" fill="none" stroke={g} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M60 113 C 52 112.5 44.5 111 41.5 106.5 C 38.8 102.4 41.2 97.6 45.4 98.2 C 48.6 98.7 49.2 102.6 46.6 103.4 C 45 103.9 43.8 102.8 44.2 101.6 C 43.6 105.6 50 109.6 60 110.2Z" fill={g} />
        <path d="M60 119 C 68 118.5 75.5 117 78.5 112.5 C 81.2 108.4 78.8 103.6 74.6 104.2 C 71.4 104.7 70.8 108.6 73.4 109.4 C 75 109.9 76.2 108.8 75.8 107.6 C 76.4 111.6 70 115.6 60 116.2Z" fill={g} />
      </g>
      <path className="lm-p lm-pl" style={{ "--d": "260ms" } as React.CSSProperties} d="M58 95 C 44 97 30 90 29 76 C 28.5 68 34 63 40 65.5 C 44.5 67.5 44 74 39.5 74 C 37 74 36 71.5 37.5 70 C 35 74 38 79 43 81 C 49 83.5 55 87 58 95Z" fill={r} stroke={g} strokeWidth="1.3" />
      <path className="lm-p lm-pr" style={{ "--d": "260ms" } as React.CSSProperties} d="M62 95 C 76 97 90 90 91 76 C 91.5 68 86 63 80 65.5 C 75.5 67.5 76 74 80.5 74 C 83 74 84 71.5 82.5 70 C 85 74 82 79 77 81 C 71 83.5 65 87 62 95Z" fill={r} stroke={g} strokeWidth="1.3" />
      <path className="lm-p lm-pl" style={{ "--d": "140ms" } as React.CSSProperties} d="M60 94 C 49 89 43 79 45 66 C 51 70 57 79 60 94Z" fill={r} stroke={g} strokeWidth="1.3" />
      <path className="lm-p lm-pr" style={{ "--d": "140ms" } as React.CSSProperties} d="M60 94 C 71 89 77 79 75 66 C 69 70 63 79 60 94Z" fill={r} stroke={g} strokeWidth="1.3" />
      <path className="lm-p lm-pc" d="M60 40 C 70 52 72 72 60 92 C 48 72 50 52 60 40Z" fill={r} stroke={g} strokeWidth="1" />
      <circle className="lm-dot" cx="60" cy="47" r="1.3" fill={g} />
      <path d="M51 92 C 54 99 66 99 69 92 C 65 95.5 55 95.5 51 92Z" fill={g} />
    </svg>
  );
}
