// Снимок экранов «Настеньки» в статический сайт для GitHub Pages.
const { chromium, devices } = require("@playwright/test");
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const BASE = "http://localhost:3100";
const OUT = process.argv[2];
const ORDERS = JSON.parse(process.argv[3]); // [{key,label,token,id}]
const ADMIN_ORDER = process.argv[4], ADMIN_PRODUCT = process.argv[5];
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "s"), { recursive: true });
fs.mkdirSync(path.join(OUT, "assets"), { recursive: true });
fs.mkdirSync(path.join(OUT, "thumbs"), { recursive: true });

const shop = [
  ["home", "/", "Главная"],
  ["catalog", "/catalog", "Каталог"],
  ["catalog-ready", "/catalog?category=ready", "Готовые букеты"],
  ["product", "/product/nezhnost", "Типовой букет: выбор цветов"],
  ["product-ready", "/product/ready-rozy-7", "Готовый букет"],
  ["cart", "/cart", "Корзина"],
  ["checkout", "/checkout", "Оформление заказа"],
  ["custom", "/custom", "Индивидуальный заказ"],
  ...ORDERS.map((o) => ["order-" + o.key, "/order/" + o.token, "Заказ: " + o.label]),
  ["orders", "/orders", "Мои заказы"],
  ["info-delivery", "/info/delivery", "Доставка и оплата"],
  ["info-privacy", "/info/privacy", "Политика ПДн"],
];
const admin = [
  ["admin-login", "/admin/login", "Вход сотрудника"],
  ["admin", "/admin", "Заказы"],
  ["admin-order", "/admin/orders/" + ADMIN_ORDER, "Карточка заказа"],
  ["admin-flowers", "/admin/flowers", "Наличие цветов"],
  ["admin-ready", "/admin/ready", "Готовые букеты"],
  ["admin-products", "/admin/products", "Каталог товаров"],
  ["admin-product", "/admin/products/" + ADMIN_PRODUCT, "Товар и рецептура"],
  ["admin-categories", "/admin/categories", "Категории"],
  ["admin-promotions", "/admin/promotions", "Акции и промокоды"],
  ["admin-delivery", "/admin/delivery", "Доставка и интервалы"],
  ["admin-analytics", "/admin/analytics", "Аналитика"],
  ["admin-staff", "/admin/staff", "Сотрудники"],
  ["admin-settings", "/admin/settings", "Настройки"],
  ["admin-notifications", "/admin/notifications", "Уведомления"],
];
const byPath = new Map([...shop, ...admin].map(([k, p]) => [p, k]));
const assetMap = new Map();

async function asset(url) {
  const u = new URL(url, BASE);
  if (u.origin !== BASE) return url;
  const key = u.pathname + u.search;
  if (assetMap.has(key)) return assetMap.get(key);
  const res = await fetch(u);
  if (!res.ok) return "";
  let buf = Buffer.from(await res.arrayBuffer());
  const ext = path.extname(u.pathname) || (res.headers.get("content-type")?.includes("css") ? ".css" : ".bin");
  const name = crypto.createHash("sha1").update(key).digest("hex").slice(0, 12) + ext;
  const rel = "assets/" + name;
  assetMap.set(key, rel);
  if (ext === ".css") {
    let css = buf.toString();
    const urls = [...css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map((m) => m[2]).filter((x) => !x.startsWith("data:"));
    for (const x of urls) {
      const r = await asset(new URL(x, u).href);
      if (r.endsWith(".woff2")) fontAssets.add(r);
      css = css.split(x).join(r.replace("assets/", ""));
    }
    buf = Buffer.from(css);
  }
  fs.writeFileSync(path.join(OUT, rel), buf);
  return rel;
}

const fontAssets = new Set();

function mapLink(href) {
  try {
    const u = new URL(href, BASE);
    if (u.origin !== BASE) return null;
    const p = u.pathname + u.search;
    if (byPath.has(p)) return byPath.get(p) + ".html";
    if (byPath.has(u.pathname)) return byPath.get(u.pathname) + ".html";
    if (u.pathname.startsWith("/catalog")) return "catalog.html";
    if (u.pathname.startsWith("/product/ready-")) return "product-ready.html";
    if (u.pathname.startsWith("/product/")) return "product.html";
    if (u.pathname.startsWith("/admin/orders/")) return "admin-order.html";
    if (u.pathname.startsWith("/admin/products/")) return "admin-product.html";
    if (u.pathname.startsWith("/info/")) return "info-delivery.html";
    if (u.pathname.startsWith("/admin")) return "admin.html";
    return null;
  } catch { return null; }
}

async function capture(page, key, p, title) {
  await page.goto(BASE + p, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "thumbs", key + ".png") });
  const data = await page.evaluate(() => {
    [...document.scripts].filter((x) => x.textContent.includes('classList.add("fl")')).forEach((x) => x.setAttribute("data-keep", ""));
    const d = document.documentElement.cloneNode(true);
    d.classList.remove("rv-on", "fl");
    d.querySelectorAll("[data-rv].in").forEach((n) => n.classList.remove("in"));
    d.querySelectorAll("script:not([data-keep]), link[rel=preload], link[rel=modulepreload], link[rel=manifest], next-route-announcer, nextjs-portal").forEach((n) => n.remove());
    return {
      html: d.outerHTML,
      css: [...document.querySelectorAll("link[rel=stylesheet]")].map((l) => l.href),
      imgs: [...document.querySelectorAll("img")].map((i) => i.getAttribute("src")).filter(Boolean),
      srcsets: [...document.querySelectorAll("img[srcset], source[srcset]")].flatMap((i) => i.getAttribute("srcset").split(",").map((x) => x.trim().split(/\s+/)[0])).filter(Boolean),
      links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
      icons: [...document.querySelectorAll("link[rel*=icon]")].map((l) => l.getAttribute("href")),
    };
  });
  let html = data.html;
  for (const c of data.css) {
    const r = await asset(c);
    const rel = new URL(c).pathname + new URL(c).search;
    html = html.split(`href="${rel}"`).join(`href="../${r}"`);
  }
  for (const s of new Set([...data.imgs, ...data.icons])) {
    if (s.startsWith("data:")) continue;
    const r = await asset(s);
    html = html.split(`"${s.replace(/&/g, "&amp;")}"`).join(`"../${r}"`).split(`"${s}"`).join(`"../${r}"`);
  }
  for (const s of new Set(data.srcsets)) {
    if (s.startsWith("data:")) continue;
    const r = await asset(s);
    html = html.split(s + " ").join("../" + r + " ");
  }
  // Шрифты — заранее (preload) и страница прозрачна, пока они не загрузятся: без вспышки запасного шрифта.
  const preloads = [...fontAssets].map((f) => `<link rel="preload" href="../${f}" as="font" type="font/woff2" crossorigin>`).join("");
  html = html.replace(/<head([^>]*)>/, `<head$1>${preloads}`);
  for (const h of new Set(data.links)) {
    const m = mapLink(h);
    html = html.split(`href="${h.replace(/&/g, "&amp;")}"`).join(`href="${m ?? "#"}"`);
  }
  html = html.replace(/<form([^>]*?)action="[^"]*"/g, "<form$1").replace(/<form/g, '<form data-static=""');
  const banner = `<div style="position:sticky;top:0;z-index:9999;background:#2b2522;color:#faf7f2;font:13px/1.4 system-ui,sans-serif;padding:8px 14px;display:flex;gap:10px;align-items:center;justify-content:space-between"><span>Предпросмотр: «${title}». Кнопки не работают</span><a href="../index.html" style="color:#faf7f2;white-space:nowrap">← все экраны</a></div>`;
  html = html.replace(/<body([^>]*)>/, `<body$1>${banner}`);
  // Плавное появление блоков (то же, что components/shop/reveal.tsx), чтобы эффекты были видны и в превью
  const reveal = `<script>(function(){if(!("IntersectionObserver"in window)||matchMedia("(prefers-reduced-motion: reduce)").matches)return;var r=document.documentElement,vh=innerHeight,io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}})},{rootMargin:"0px 0px -8% 0px",threshold:0.08});document.querySelectorAll("[data-rv]").forEach(function(el){if(el.getBoundingClientRect().top<vh)el.classList.add("in");else io.observe(el)});r.classList.add("rv-on")})();(function(){var h=document.getElementById("site-header");if(!h)return;function u(){h.toggleAttribute("data-solid",scrollY>24)}u();addEventListener("scroll",u,{passive:true})})()</script>`;
  html = html.replace("</body>", reveal + "</body>");
  html = html.replace("</body>", `<script>document.addEventListener("submit",e=>e.preventDefault());document.addEventListener("click",e=>{const b=e.target.closest("button");if(b&&!b.closest("a"))e.preventDefault()},true)</script></body>`);
  fs.writeFileSync(path.join(OUT, "s", key + ".html"), "<!DOCTYPE html>" + html);
}

(async () => {
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const ctx = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  // Состояние устройства: корзина и «мои заказы»
  await page.goto(BASE + "/product/nezhnost", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^В корзину/ }).click();
  await page.goto(BASE + "/product/ready-rozy-7", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^В корзину/ }).click();
  await page.evaluate((orders) => localStorage.setItem("nastenka.orders.v1", JSON.stringify(orders.map((o, i) => ({ token: o.token, number: o.number, createdAt: new Date(Date.now() - i * 864e5).toISOString() })))), ORDERS);
  for (const [k, p, t] of shop) await capture(page, k, p, t);
  await capture(page, ...admin[0]);
  await page.getByLabel("Логин").fill("admin");
  await page.getByLabel("Пароль").fill("admin-demo-pass");
  await page.getByRole("button", { name: /Войти/ }).click();
  await page.waitForURL(/\/admin$/);
  for (const a of admin.slice(1)) await capture(page, ...a);
  await browser.close();
  fs.writeFileSync(path.join(OUT, "screens.json"), JSON.stringify({ shop: shop.map(([k, , t]) => ({ k, t })), admin: admin.map(([k, , t]) => ({ k, t })) }));
  console.log("ok", shop.length + admin.length, "screens,", assetMap.size, "assets");
})().catch((e) => { console.error(e); process.exit(1); });
