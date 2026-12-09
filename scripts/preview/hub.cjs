const fs = require("fs"), path = require("path");
const OUT = process.argv[2];
const S = JSON.parse(fs.readFileSync(path.join(OUT, "screens.json"), "utf8"));
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const card = (x) => `<a class="shot" href="s/${x.k}.html"><span class="ph"><img src="thumbs/${x.k}.webp" alt="" loading="lazy" width="300" height="492"></span><span class="cap">${esc(x.t)}</span></a>`;
const flows = [
  ["Готовый букет", "Уже собран и стоит в магазине", ["В корзину", "Резерв на 15 минут", "Оплата", "Самовывоз или доставка"]],
  ["Типовой букет", "Собирается по рецепту, покупатель выбирает цвета", ["Заявка без оплаты", "Флорист проверяет наличие", "Подтверждение или замена", "Оплата по ссылке", "Сборка и выдача"]],
  ["Индивидуальный", "Описание, бюджет и до трёх фото-примеров", ["Заявка", "Флорист называет цену", "Оплата по ссылке", "Сборка, фото букета", "Выдача"]],
];
const html = `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Настенька — предпросмотр</title>
<meta name="description" content="Статический предпросмотр экранов интернет-магазина цветов «Настенька»: витрина для покупателя и панель продавца, демо-данные.">
<link rel="icon" href="assets/icon.svg">
<style>
/* VOICE: тёплый, спокойный, как витрина самого магазина
   IDEA: альбом-раскладка экранов, как пробные отпечатки у флориста на столе
   PICTURE: ряды телефонных экранов — сам продукт и есть картинка
   COLOUR and TYPE: палитра сайта — сливки, лён, терракота; Georgia для заголовков, системный шрифт
   LAYOUT: шапка с сутью, схема трёх сценариев, сетки экранов по разделам, устройство внизу */
:root{--cream:#faf7f2;--sand:#f1ebe2;--linen:#e7ded1;--ink:#2f2a25;--soft:#6b6157;--accent:#8c5a4f;--sage:#6f8a74}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--cream);color:var(--ink);font:16px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;overflow-x:clip}
h1,h2{font-family:Georgia,"Times New Roman",serif;font-weight:600;line-height:1.08;text-wrap:balance;margin:0}
h1{font-size:clamp(34px,6vw,52px)}h2{font-size:clamp(24px,3.4vw,32px)}
.wrap{max-width:1240px;margin:0 auto;padding:0 max(5vw,16px)}
header{padding:clamp(28px,5vw,64px) 0 28px;border-bottom:1px solid var(--linen)}
.brand{display:flex;align-items:center;gap:10px;color:var(--accent);font-family:Georgia,serif;font-size:18px;margin-bottom:22px}
.brand img{width:30px;height:30px}
.lede{max-width:62ch;color:var(--soft);font-size:17px;margin:16px 0 0}
.note{display:inline-block;margin-top:18px;background:var(--sand);border-radius:999px;padding:6px 14px;font-size:14px;color:var(--soft)}
nav.jump{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
nav.jump a{background:#fff;border:1px solid var(--linen);border-radius:999px;padding:10px 16px;color:var(--ink);text-decoration:none;min-height:44px;display:inline-flex;align-items:center}
nav.jump a:hover,nav.jump a:focus-visible{border-color:var(--accent);outline:none}
section{padding:clamp(28px,4vw,56px) 0}
.sub{color:var(--soft);margin:8px 0 22px;max-width:62ch}
.flows{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}
.flow{background:#fff;border:1px solid var(--linen);border-radius:20px;padding:20px}
.flow b{font-size:18px}.flow p{margin:4px 0 14px;color:var(--soft);font-size:15px}
.flow ol{margin:0;padding:0;list-style:none;counter-reset:s}
.flow li{counter-increment:s;position:relative;padding:6px 0 6px 34px;font-size:15px}
.flow li::before{content:counter(s);position:absolute;left:0;top:5px;width:24px;height:24px;border-radius:50%;background:var(--sand);color:var(--accent);font-size:13px;display:grid;place-items:center;font-weight:600}
.flow li:not(:last-child)::after{content:"";position:absolute;left:11.5px;top:30px;bottom:-6px;width:1px;background:var(--linen)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(46%,190px),1fr));gap:22px 16px}
.shot{display:flex;flex-direction:column;gap:10px;text-decoration:none;color:var(--ink)}
.ph{display:block;border-radius:22px;overflow:hidden;border:6px solid var(--ink);background:var(--sand);aspect-ratio:300/492;box-shadow:0 10px 24px -14px rgba(47,42,37,.45);transition:transform .2s}
.ph img{display:block;width:100%;height:100%;object-fit:cover;object-position:top}
.shot:hover .ph,.shot:focus-visible .ph{transform:translateY(-4px)}
.shot:focus-visible{outline:2px solid var(--accent);outline-offset:4px;border-radius:24px}
.cap{font-size:15px;line-height:1.3}
.arch{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px}
.arch div{background:var(--sand);border-radius:18px;padding:18px}
.arch h3{margin:0 0 6px;font-size:16px}.arch p{margin:0;color:var(--soft);font-size:15px}
footer{border-top:1px solid var(--linen);padding:24px 0 40px;color:var(--soft);font-size:14px}
@media (prefers-reduced-motion:reduce){.ph{transition:none}}
</style></head><body>
<header><div class="wrap">
<div class="brand"><img src="assets/icon.svg" alt="">Настенька</div>
<h1>Интернет-магазин цветов: все экраны</h1>
<p class="lede">Предпросмотр дизайна и устройства сайта для семейного цветочного магазина в с. Александровском. Нажмите на экран, чтобы открыть его: страницы настоящие, снятые с работающего приложения, но кнопки и формы здесь не работают.</p>
<span class="note">Товары, цены, фото и заказы демонстрационные, оплата не подключена</span>
<nav class="jump" aria-label="Разделы"><a href="logo/"><b>Логотип →</b></a><a href="alenkiy/"><b>Концепт «Аленький цветочек» →</b></a><a href="alenkiy/research.html">Сводка по референсам</a><a href="bloom/">Цветение</a><a href="concepts/index.html"><b>Три концепта →</b></a><a href="rich/silk/">Шёлк</a><a href="rich/petals/">Лепестки</a><a href="rich/garden/">Сад</a><a href="#flows">Как покупают</a><a href="#shop">Витрина · ${S.shop.length}</a><a href="#admin">Панель продавца · ${S.admin.length}</a><a href="#arch">Устройство</a></nav>
</div></header>
<main class="wrap">
<section id="flows"><h2>Три пути покупки</h2><p class="sub">Деньги списываются только тогда, когда магазин точно может собрать букет.</p>
<div class="flows">${flows.map(([t, d, st]) => `<div class="flow"><b>${t}</b><p>${d}</p><ol>${st.map((s) => `<li>${s}</li>`).join("")}</ol></div>`).join("")}</div></section>
<section id="shop"><h2>Витрина для покупателя</h2><p class="sub">С телефона, без регистрации. Корзина и черновик заказа сохраняются на устройстве, заказ открывается по секретной ссылке.</p>
<div class="grid">${S.shop.map(card).join("")}</div></section>
<section id="admin"><h2>Панель продавца</h2><p class="sub">Для флориста и владельца: заказы, наличие цветов, готовые букеты, каталог, акции, доставка, аналитика. Вход по логину и паролю.</p>
<div class="grid">${S.admin.map(card).join("")}</div></section>
<section id="arch"><h2>Как устроено</h2><p class="sub">Подробности — в репозитории, папка docs.</p>
<div class="arch">
<div><h3>Приложение</h3><p>Next.js 16 и React 19, TypeScript, Tailwind CSS 4. Устанавливается на телефон как приложение (PWA).</p></div>
<div><h3>Данные</h3><p>PostgreSQL 16 и Prisma. Деньги в копейках, время по Томску, защита от двойной продажи и двойной брони интервала на уровне базы.</p></div>
<div><h3>Оплата</h3><p>Отдельный модуль платёжного сервиса: сейчас тестовый, готов адаптер ЮKassa с чеками 54-ФЗ. Статус оплаты всегда сверяется с сервисом.</p></div>
<div><h3>Безопасность</h3><p>Пароли argon2id, сессии в базе, ограничение попыток входа, личные данные покупателя скрыты до проверки телефона.</p></div>
<div><h3>Сервер</h3><p>Docker на одном VPS в РФ: база, приложение, фоновые задачи, HTTPS через Caddy, ежедневные копии.</p></div>
<div><h3>Проверки</h3><p>84 автотеста логики заказов и оплат и 12 браузерных тестов на экране телефона.</p></div>
</div></section>
</main>
<footer><div class="wrap">«Настенька» · предпросмотр, снятый ${new Date().toLocaleDateString("ru-RU", { timeZone: "Asia/Tomsk" })}</div></footer>
</body></html>`;
fs.writeFileSync(path.join(OUT, "index.html"), html);
fs.copyFileSync(path.join(__dirname, "../../public/icon.svg"), path.join(OUT, "assets/icon.svg"));
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
console.log("hub ok");
