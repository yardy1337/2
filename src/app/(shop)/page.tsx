import Link from "next/link";
import { listCatalog } from "@/server/catalog/catalog";
import { prisma } from "@/server/db";
import { getSettings } from "@/server/settings";
import { ProductRail } from "@/components/shop/product-card";
import { HeroAsk } from "@/components/shop/hero-ask";
import { Sprig } from "@/components/shop/ornament";
import { LiveMark } from "@/components/shop/live-mark";
import { SignaturePicker, type SigOption } from "@/components/shop/signature";
import { listSlots } from "@/server/delivery/slots";
import { addDays, shopDate } from "@/lib/time";
import { formatRub } from "@/lib/money";
import { imageUrl } from "@/lib/images";

type Cards = Awaited<ReturnType<typeof listCatalog>>;

export default async function Home() {
  const now = new Date();
  const today = shopDate();
  const [ready, standardAll, popularAll, gifts, sigCards, promos, settings, slotsToday, slotsTomorrow] = await Promise.all([
    listCatalog({ type: "READY", limit: 8 }),
    listCatalog({ type: "STANDARD" }),
    listCatalog({ type: "STANDARD", popular: true, limit: 12 }),
    listCatalog({ type: "ADDON", limit: 8 }),
    listCatalog({ category: "alenkiy", sort: "price_asc" }),
    prisma.promotion.findMany({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } }, take: 3 }),
    getSettings(),
    listSlots(today, "DELIVERY"),
    listSlots(addDays(today, 1), "DELIVERY"),
  ]);
  const city = settings.city.toLowerCase();
  const sigSlugs = new Set(sigCards.map((c) => c.slug));
  const standard = standardAll.filter((c) => !sigSlugs.has(c.slug));
  const popular = popularAll.filter((c) => !sigSlugs.has(c.slug)).slice(0, 8);
  const fresh = standard.slice(0, 8);
  const sig: SigOption[] = sigCards
    .map((c) => ({ id: c.id, slug: c.slug, n: Number(c.slug.match(/(\d+)$/)?.[1] ?? 0), priceKop: c.priceKop, imageKey: c.imageKey, name: c.name, available: c.availability !== "UNAVAILABLE" }))
    .filter((o) => o.n > 0)
    .sort((a, b) => a.n - b.n);
  const weekly = standard.find((c) => c.isPremium && c.availability !== "UNAVAILABLE") ?? standard[0];
  const openToday = slotsToday.filter((x) => x.available);
  const slotDay = openToday.length ? "сегодня" : "завтра";
  const slotList = openToday.length ? slotsToday : slotsTomorrow;
  const from = (cards: Cards) => {
    const p = cards.map((c) => c.priceKop).filter((x): x is number => x != null);
    return p.length ? `от ${formatRub(Math.min(...p))}` : "";
  };
  const many = (n: number, one: string, few: string, lots: string) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : lots}`;

  const dary = [
    { n: "I", title: "Венец", href: "/catalog?type=STANDARD", img: "/brand/dar-venec.webp", text: "Букеты на заказ — пышные, праздничные: юбилей, свадьба, выпускной. Флорист проверит наличие и подтвердит.", note: [from(standard), many(standard.length, "букет", "букета", "букетов")].filter(Boolean).join(" · ") },
    { n: "II", title: "Зеркальце", href: "/catalog?type=ADDON", img: "/brand/dar-zerkalce.webp", text: "Подарки к букету: игрушки, сладости, открытки — чтобы порадовать ещё.", note: [from(gifts), "к любому букету"].filter(Boolean).join(" · ") },
    sig.length
      ? { n: "III", title: "Аленький цветочек", href: "#alenkiy", img: "/brand/dar-cvetochek.webp", text: "Фирменный букет лавки — только алые розы. Тот самый, «краше которого нет на белом свете».", note: [from(sigCards), `${sig[0].n}–${sig[sig.length - 1].n} роз`].filter(Boolean).join(" · "), hl: true }
      : { n: "III", title: "Аленький цветочек", href: "/catalog?type=READY", img: "/brand/dar-cvetochek.webp", text: "Готовые букеты: уже собраны, можно оплатить сразу.", note: "готово сегодня", hl: true },
  ];

  return (
    <div className="flex flex-col">
      {/* ───── Первый экран ───── */}
      <section data-hero className="bleed relative -mt-[calc(5.5rem+env(safe-area-inset-top))] sm:-mt-[calc(6.5rem+env(safe-area-inset-top))] isolate overflow-hidden min-h-[100svh] flex items-end lg:items-center">
        <div className="absolute inset-0 lg:left-[28%] -z-10 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/rose-red.webp"
            srcSet="/brand/rose-red-s.webp 900w, /brand/rose-red.webp 1800w"
            sizes="(max-width: 1024px) 100vw, 72vw"
            alt=""
            fetchPriority="high"
            decoding="async"
            className="w-full h-full object-cover object-[60%_40%] lg:[animation:breathe_16s_ease-in-out_infinite_alternate] lg:will-change-transform"
          />
          <div className="absolute inset-0 bg-[linear-gradient(0deg,#0b0908_8%,rgb(11_9_8/0.55)_45%,transparent_80%)] lg:bg-[linear-gradient(90deg,#0b0908_0%,rgb(11_9_8/0.85)_22%,rgb(11_9_8/0.15)_60%,rgb(11_9_8/0.35)_100%),linear-gradient(0deg,#0b0908_0%,transparent_30%)]" />
        </div>
        <Sprig className="hidden lg:block absolute right-[4%] bottom-[6%] w-[min(520px,36vw)] -scale-x-100 -z-10 opacity-90" />
        <div className="mx-auto max-w-6xl w-full px-4 sm:px-6 pb-12 pt-32 lg:py-28">
          <p className="reveal flex items-center gap-3 mb-5"><i className="w-10 h-px bg-gold" /><span className="caps text-[14px]">цветочная лавка · {city}</span></p>
          <h1 className="reveal font-display font-medium text-[clamp(2.9rem,7vw,6.8rem)] leading-[0.92] tracking-[-0.015em] max-w-[12ch] [animation-delay:80ms]">
            Что тебе привезти, <em className="block gold-text gold-glint glint-once">дочь моя милая?</em>
          </h1>
          <p className="reveal mt-5 text-[16px] sm:text-[18px] leading-relaxed text-ink/75 max-w-[470px] [animation-delay:160ms]">
            Как в сказке: кому венец, кому зеркальце хрустальное, а кому — аленький цветочек. Напишите, кому и по какому поводу, — подберём букет из того, что есть в лавке.
          </p>
          <div className="reveal mt-7 [animation-delay:240ms]"><HeroAsk /></div>
        </div>
        <div className="scroll-cue hidden lg:flex absolute bottom-7 right-[max(22px,4vw)] items-center gap-3 text-[12px] tracking-[0.2em] uppercase text-ink/50" aria-hidden>листайте<i /></div>
      </section>

      <div className="bleed" data-rv="band" aria-hidden><div className="orn-band" /></div>

      {/* ───── Три дара ───── */}
      <section className="pt-20 sm:pt-28">
        <Head kicker="три дара" title={<>Старшей — венец,<br />средней — зеркальце,<br /><em className="gold-text gold-glint">младшей — цветочек</em></>}>
          Купец спросил дочерей, что им привезти из-за моря. Мы разложили лавку так же — три просьбы, три настроения.
        </Head>
        <div data-rv className="-mx-4 sm:mx-0 px-4 sm:px-0 overflow-x-auto overscroll-x-contain snap-x snap-mandatory sm:overflow-visible">
          <div className="grid grid-flow-col auto-cols-[82%] sm:grid-flow-row sm:grid-cols-3 gap-4 sm:gap-5">
            {dary.map((d) => (
              <Link key={d.n} href={d.href} className="snap-start group relative isolate overflow-hidden aspect-[3/4.2] bg-lac-2">
                {d.img && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={d.img} alt="" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover -z-20 brightness-[.8] saturate-[.92] transition-transform duration-[1200ms] ease-[cubic-bezier(.2,.7,.2,1)] [@media(hover:hover)]:group-hover:scale-105" />
                )}
                <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(11_9_8/0.1)_30%,rgb(11_9_8/0.94)_100%)]" />
                <div className={`absolute inset-3 border pointer-events-none ${d.hl ? "border-accent-dark/80" : "border-gold-2/35"}`} />
                <div className="absolute inset-x-0 bottom-0 p-7 sm:p-8">
                  <p className="font-display italic text-xl text-gold-2">{d.n}</p>
                  <h3 className="font-display text-[34px] sm:text-[40px] leading-none mt-1.5 mb-2.5">{d.title}</h3>
                  <p className="text-[15px] leading-snug text-ink/75 mb-4">{d.text}</p>
                  <p className="text-[13px] text-gold tracking-wide">{d.note} →</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
        <p className="mt-6 text-ink-soft text-[15px]">Нужно что-то особенное? <Link href="/custom" className="text-gold-2 underline decoration-gold/40 underline-offset-4">Опишите идею и бюджет</Link> — флорист соберёт индивидуальный букет.</p>
      </section>

      {/* ───── Фирменный букет ───── */}
      {sig.length > 0 && (
        <section id="alenkiy" className="bleed mt-24 sm:mt-32 scroll-mt-16 overflow-hidden text-center py-[90px] sm:py-[130px] bg-[radial-gradient(70%_60%_at_50%_40%,#2a0b0e_0%,#0b0908_70%)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <p data-rv className="caps text-[14px]">фирменный букет</p>
            <h2 data-rv className="font-display font-medium text-[clamp(2.6rem,6vw,5rem)] leading-[0.98] mt-3 mx-auto max-w-[14ch]">Аленький <em className="gold-text gold-glint">цветочек</em></h2>
            <p data-rv className="text-ink-soft text-[16px] sm:text-[18px] leading-relaxed mt-5 mx-auto max-w-[520px]">Алые розы одного сорта, атласная лента цвета киновари и открытка с вашими словами. Собираем в день доставки.</p>
            <div data-rv="img" className="sig-stage relative w-[min(760px,92vw)] mx-auto mt-12 aspect-[4/3]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(sig[0].imageKey) ?? "/brand/rose-red-s.webp"} alt="Алые розы (фото-пример)" loading="lazy" decoding="async" className="w-full h-full object-cover" />
              <Sprig className="hidden sm:block absolute left-[-26px] bottom-[-34px] w-[300px]" />
              <Sprig className="hidden sm:block absolute right-[-26px] bottom-[-34px] w-[300px] -scale-x-100" />
            </div>
            <div data-rv><SignaturePicker options={sig} /></div>
          </div>
        </section>
      )}

      {promos.length > 0 && (
        <section className="pt-16 grid gap-4 sm:grid-cols-2">
          {promos.map((p) => (
            <div key={p.id} data-rv className="relative border border-linen bg-[radial-gradient(120%_140%_at_100%_0%,#2a0b0e,transparent)] px-6 py-5">
              <p className="caps text-[14px]">акция{p.isDemo ? " · тест" : ""}</p>
              <p className="font-display text-2xl mt-1">{p.name}</p>
              {p.description && <p className="text-sm text-ink-soft mt-1">{p.description}</p>}
            </div>
          ))}
        </section>
      )}

      <section className="pt-24 sm:pt-32 -mb-8 sm:-mb-14">
        <Head kicker="витрина сегодня" title={<>Что сейчас<br /><em className="gold-text gold-glint">на столе у флориста</em></>}>
          Состав меняется с каждой поставкой. Готовые букеты можно оплатить сразу, букеты на заказ флорист сначала подтвердит.
        </Head>
      </section>
      <Rail kicker="на столе у флориста" title="Готовы сегодня" href="/catalog?type=READY" items={ready} empty="Сейчас готовых букетов нет — закажите букет с подтверждением флориста." />
      <Rail kicker="чаще всего просят" title="Любимые букеты" href="/catalog?popular=1" items={popular} />
      <Rail kicker="из новой поставки" title="Новинки" href="/catalog?type=STANDARD" items={fresh} />
      <Rail kicker="зеркальце" title="Подарки к букету" href="/catalog?type=ADDON" items={gifts} />

      {/* ───── О названии ───── */}
      <section className="bleed mt-24 sm:mt-32 grid lg:grid-cols-[0.9fr_1.1fr] bg-lac-2">
        <figure className="relative m-0 aspect-[4/3] lg:aspect-auto lg:min-h-[640px] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/still-life-s.webp" alt="Я. ван Хулсдонк. Натюрморт с цветами, XVII век" loading="lazy" decoding="async" data-rv="img" className="absolute inset-0 w-full h-full object-cover" />
          <figcaption className="absolute left-4 bottom-3 text-[11px] text-ink/55">Я. ван Хулсдонк, натюрморт с цветами, XVII в. · общественное достояние</figcaption>
        </figure>
        <div data-rv style={{ "--rv-d": "150ms" } as React.CSSProperties} className="px-5 sm:px-12 lg:px-16 py-16 lg:py-24 flex flex-col justify-center max-w-[720px]">
          <p className="caps text-[14px]">о названии</p>
          <blockquote className="mt-6 font-display italic text-[clamp(1.75rem,3vw,2.8rem)] leading-[1.15]">
            <span className="float-left not-italic font-[family-name:var(--font-caps)] text-[3.2em] leading-[0.8] mr-3 mt-1.5 text-accent-dark [text-shadow:0_0_30px_rgb(215_38_61/0.4)]">А</span>
            привези ты мне аленькой цветочек, которого бы не было краше на белом свете.
          </blockquote>
          <p className="mt-5 text-sm text-ink-soft">С. Т. Аксаков, «Аленький цветочек», 1858</p>
          <div className="mt-9 text-[16px] sm:text-[17px] leading-[1.7] text-ink/80 flex flex-col gap-3.5">
            <p>Лавка названа в честь младшей купеческой дочери. Сёстры просили золото и самоцветы, а Настенька — один цветок. Ради него отец прошёл полсвета.</p>
            <p>Для нас это история о том же, что и наша работа: подарок ценен не ценой, а тем, что его нашли и привезли именно вам.</p>
          </div>
        </div>
      </section>

      {/* ───── Путь гонца ───── */}
      <section className="pt-24 sm:pt-32">
        <Head kicker="путь гонца" title={<>От заказа<br /><em className="gold-text gold-glint">до вашей двери</em></>}>
          Статус заказа видно на сайте в разделе «Мои заказы». Ночью лавка закрыта, но заказ можно оставить на утро.
        </Head>
        <ol className="grid grid-cols-2 lg:grid-cols-4 border-t border-linen gap-y-6">
          {[
            ["Заказ принят", "Готовый букет оплачиваете сразу. Букет на заказ флорист сначала проверит — деньги не спишутся до подтверждения."],
            ["Собираем", "Флорист собирает из текущей поставки. Если какого-то цветка нет — предложит замену, решаете вы."],
            ["Гонец в пути", "Доставка по селу в выбранный интервал."],
            ["У двери", "Или самовывоз из лавки — бесплатно."],
          ].map(([t, s], i) => (
            <li key={t} data-rv style={{ "--rv-d": `${i * 130}ms` } as React.CSSProperties} className="relative pt-8 pr-6">
              <span className={`absolute -top-[6px] left-0 size-[11px] rounded-full border ${i < 2 ? "bg-accent-dark border-accent-dark shadow-[0_0_0_6px_rgb(215_38_61/0.18)]" : "bg-lac border-gold"}`} />
              <p className="text-[12px] tracking-[0.1em] uppercase text-gold mb-2.5">шаг {i + 1}</p>
              <p className="font-display text-[26px] sm:text-[30px] leading-none">{t}</p>
              <p className="text-[14px] sm:text-[15px] leading-relaxed text-ink-soft mt-2.5">{s}</p>
            </li>
          ))}
        </ol>
        {slotList.length > 0 && (
          <div data-rv className="mt-12">
            <p className="text-[14px] text-ink-soft mb-3.5">Доставка {slotDay}, {settings.city}:</p>
            <div className="flex flex-wrap gap-2.5">
              {slotList.map((x) => (
                <Link key={x.id} href="/catalog" aria-disabled={!x.available} className={`border rounded-[2px] px-[18px] py-3.5 min-w-[150px] transition-colors ${x.available ? "border-linen hover:border-gold-2 hover:bg-gold/5" : "border-linen opacity-35 pointer-events-none"}`}>
                  <b className="block font-medium tabular-nums">{x.startTime}–{x.endTime}</b>
                  <span className="text-[13px] text-ink-soft">{x.available ? many(x.left, "место", "места", "мест") : x.reason?.toLowerCase()}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/info/delivery" className="btn-secondary">Доставка и оплата</Link>
          <Link href="/orders" className="btn-secondary">Мои заказы</Link>
        </div>
      </section>

      {/* ───── Плитки ───── */}
      <section className="pt-20 sm:pt-28">
        <div className="grid grid-cols-1 lg:grid-cols-6 lg:auto-rows-[minmax(220px,auto)] gap-4">
          {weekly && (
            <Link href={`/product/${weekly.slug}`} data-rv className="group relative isolate overflow-hidden min-h-[420px] lg:col-span-4 lg:row-span-2 border border-gold/15 bg-lac-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(weekly.imageKey) ?? "/brand/rose-red-s.webp"} alt="" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover -z-10 brightness-[.7] transition-transform duration-[1200ms] ease-[cubic-bezier(.2,.7,.2,1)] [@media(hover:hover)]:group-hover:scale-105" />
              <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,transparent_40%,rgb(11_9_8/0.9)_100%)]" />
              <div className="absolute left-7 right-7 bottom-7 sm:left-9 sm:bottom-9">
                <p className="caps text-[14px]">букет недели{weekly.isExamplePhoto ? " · фото-пример" : ""}</p>
                <h3 className="font-display text-[38px] sm:text-[46px] leading-[1.02] mt-2 mb-2.5">{weekly.name}</h3>
                <p className="text-[15px] text-ink/80">{weekly.priceKop != null ? formatRub(weekly.priceKop) : "цена по запросу"}{weekly.shortComposition ? ` · ${weekly.shortComposition}` : ""}</p>
              </div>
            </Link>
          )}
          <div data-rv style={{ "--rv-d": "100ms" } as React.CSSProperties} className="relative overflow-hidden border border-gold/15 bg-lac-2 p-7 sm:p-[30px] lg:col-span-2">
            <p className="caps text-[14px]">открытка</p>
            <h3 className="font-display text-[32px] leading-[1.02] mt-2">Ваши слова — в букете</h3>
            <div className="post-note relative mt-5 bg-[#f2e8d8] text-[#2a1f1a] px-6 py-5 font-display italic text-[22px] leading-[1.3]">Мамочка, с юбилеем! Ты у нас самая красивая.</div>
          </div>
          <div data-rv style={{ "--rv-d": "200ms" } as React.CSSProperties} className="border border-gold/15 p-7 sm:p-[30px] lg:col-span-2 bg-[linear-gradient(160deg,#3a0a10,#160b0b)]">
            <p className="caps text-[14px]">самовывоз</p>
            <p className="font-display text-[64px] leading-none mt-2 gold-text">0 ₽</p>
            <h3 className="font-display text-[32px] leading-[1.02] mt-2 mb-2.5">Заберите сами</h3>
            <p className="text-[15px] leading-relaxed text-ink-soft">{settings.address} — букет будет ждать готовым к выбранному часу.</p>
          </div>
          <div data-rv className="relative overflow-hidden border border-gold/15 bg-lac-2 p-7 sm:p-[30px] min-h-[300px] lg:min-h-0 lg:col-span-3">
            <p className="caps text-[14px]">приложение</p>
            <h3 className="font-display text-[32px] leading-[1.02] mt-2 mb-2.5 max-w-[12ch]">Лавка на экране телефона</h3>
            <p className="text-[15px] leading-relaxed text-ink-soft max-w-[300px] sm:max-w-[360px]">Сайт ставится как приложение: иконка с цветочком, заказы и их статусы — под рукой.</p>
            <div className="absolute right-6 -bottom-10 w-[150px] h-[240px] rounded-[26px] border border-linen bg-lac grid justify-items-center content-start pt-12" aria-hidden>
              <span className="size-14 rounded-[14px] bg-lac-3 border border-gold grid place-items-center"><LiveMark id="am" size={30} /></span>
              <small className="text-[11px] text-ink-soft mt-1.5">Настенька</small>
            </div>
          </div>
          <div data-rv style={{ "--rv-d": "100ms" } as React.CSSProperties} className="border border-gold/15 bg-lac-3 p-7 sm:p-[30px] lg:col-span-3">
            <p className="caps text-[14px]">доставка и оплата</p>
            <h3 className="font-display text-[32px] leading-[1.02] mt-2 mb-2.5">По селу — {formatRub(settings.deliveryBasePriceKop)}</h3>
            <p className="text-[15px] leading-relaxed text-ink-soft max-w-[420px]">Готовый букет оплачиваете на сайте сразу. Букет на заказ — после подтверждения флориста: деньги не спишутся, пока он не проверит наличие цветов.</p>
          </div>
        </div>
      </section>

      <div className="bleed mt-24 sm:mt-32" data-rv="band" aria-hidden><div className="orn-band" /></div>

      {/* ───── Финал ───── */}
      <section data-rv className="pt-24 pb-6 text-center">
        <LiveMark id="fm" mode="live" size={92} className="mx-auto drop-shadow-[0_10px_40px_rgb(215_38_61/0.35)]" />
        <p className="caps text-[14px] mt-6">{city}</p>
        <h2 className="font-display text-[clamp(2.4rem,5vw,4.5rem)] leading-[0.98] mt-4 mb-8 max-w-[16ch] mx-auto">Найдём ваш <em className="gold-text gold-glint">аленький цветочек</em></h2>
        <Link href="/catalog" className="btn-primary shine !px-8">Выбрать букет</Link>
      </section>
    </div>
  );
}


function Head({ kicker, title, children }: { kicker: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div data-rv className="grid lg:grid-cols-2 gap-5 lg:gap-10 items-end mb-10 sm:mb-14">
      <div>
        <p className="caps text-[14px]">{kicker}</p>
        <h2 className="font-display font-medium text-[clamp(2.3rem,5vw,4.6rem)] leading-[0.98] tracking-[-0.01em] mt-3">{title}</h2>
      </div>
      <p className="text-ink-soft text-[16px] sm:text-[17px] leading-relaxed max-w-[460px] lg:justify-self-end">{children}</p>
    </div>
  );
}

function Rail({ kicker, title, href, items, empty }: { kicker: string; title: string; href: string; items: Cards; empty?: string }) {
  if (items.length === 0 && !empty) return null;
  return (
    <section className="pt-20 sm:pt-28">
      <div data-rv className="flex items-end justify-between gap-4 mb-7 sm:mb-9">
        <div>
          <p className="caps text-[14px]">{kicker}</p>
          <h2 className="font-display text-[clamp(2rem,4vw,3.4rem)] leading-none mt-2">{title}</h2>
        </div>
        <Link href={href} className="shrink-0 text-sm text-gold-2 hover:text-ink pb-1">Все →</Link>
      </div>
      <div data-rv style={{ "--rv-d": "120ms" } as React.CSSProperties}>{items.length ? <ProductRail items={items} /> : <p className="text-ink-soft">{empty}</p>}</div>
    </section>
  );
}
