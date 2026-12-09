/* Хохломская «травка»: стебель, завитки-осочки, листья и ягоды. Рисована для проекта. */
export function Sprig({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 560 300" className={className} aria-hidden>
      <defs>
        <linearGradient id="spr-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8A6A2B" /><stop offset=".4" stopColor="#E9CF8B" /><stop offset=".65" stopColor="#B48D3E" /><stop offset="1" stopColor="#F1DDA2" />
        </linearGradient>
        <radialGradient id="spr-b" cx=".35" cy=".3"><stop offset="0" stopColor="#F0475C" /><stop offset=".6" stopColor="#B3121F" /><stop offset="1" stopColor="#5E0710" /></radialGradient>
        <path id="spr-curl" d="M0 0 C -4 -16 12 -26 22 -16 C 30 -8 22 4 12 0 C 18 -4 16 -12 9 -12 C 2 -12 0 -6 0 0Z" fill="url(#spr-g)" />
        <path id="spr-leaf" d="M0 0 C 8 -12 26 -14 40 -10 C 28 -2 14 6 0 0Z" fill="url(#spr-g)" />
        <g id="spr-ber"><circle cx="-5" cy="2" r="5" fill="url(#spr-b)" /><circle cx="5" cy="2" r="5" fill="url(#spr-b)" /><circle cx="0" cy="-6" r="5" fill="url(#spr-b)" /></g>
      </defs>
      <path d="M10 290 C 90 250 120 170 200 150 C 280 130 300 70 380 60 C 450 52 500 80 540 40" fill="none" stroke="url(#spr-g)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M200 150 C 230 190 280 200 320 190" fill="none" stroke="url(#spr-g)" strokeWidth="1.6" />
      <path d="M380 60 C 390 100 430 120 470 112" fill="none" stroke="url(#spr-g)" strokeWidth="1.4" />
      <use href="#spr-curl" transform="translate(90 255) rotate(-30) scale(1.4)" />
      <use href="#spr-curl" transform="translate(155 185) rotate(-70) scale(1.6)" />
      <use href="#spr-curl" transform="translate(278 123) rotate(-40) scale(1.3)" />
      <use href="#spr-curl" transform="translate(324 184) rotate(60) scale(1.1)" />
      <use href="#spr-curl" transform="translate(455 45) rotate(-20) scale(1.2)" />
      <use href="#spr-leaf" transform="translate(140 215) rotate(30)" />
      <use href="#spr-leaf" transform="translate(330 85) rotate(-150)" />
      <use href="#spr-leaf" transform="translate(460 113) rotate(10) scale(.85)" />
      <use href="#spr-ber" transform="translate(318 190)" />
      <use href="#spr-ber" transform="translate(468 108)" />
      <use href="#spr-ber" transform="translate(540 40)" />
      <use href="#spr-ber" transform="translate(200 150)" />
    </svg>
  );
}
