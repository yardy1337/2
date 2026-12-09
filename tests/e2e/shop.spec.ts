import { expect, test, type Page } from "@playwright/test";

async function noHorizontalScroll(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "горизонтальная прокрутка на мобильном").toBeLessThanOrEqual(cw);
}

// ТЗ §21, тест 15: мобильная версия без горизонтальной прокрутки
for (const path of ["/", "/catalog", "/catalog?category=ready", "/product/nezhnost", "/product/ready-rozy-7", "/cart", "/custom", "/orders", "/info/delivery"]) {
  test(`мобильная вёрстка: ${path}`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await noHorizontalScroll(page);
  });
}

// ТЗ §21, тест 12: админка недоступна без входа
test("админка требует вход", async ({ page, request }) => {
  for (const p of ["/admin", "/admin/orders/nonexistent", "/admin/flowers", "/admin/settings", "/admin/staff", "/admin/analytics"]) {
    await page.goto(p);
    await expect(page).toHaveURL(/\/admin\/login/);
  }
  const r = await request.post("/api/cron/minute");
  expect([401, 403]).toContain(r.status());
});

test("типовой букет: корзина → оформление → страница заказа без оплаты", async ({ page }) => {
  await page.goto("/product/nezhnost");
  await page.getByRole("button", { name: /^В корзину/ }).click();
  await page.getByRole("link", { name: /оформить/ }).click();
  await expect(page).toHaveURL(/\/cart/);
  await page.getByRole("link", { name: /Оформить/ }).first().click();
  await expect(page).toHaveURL(/\/checkout/);
  await noHorizontalScroll(page);

  await page.getByLabel("Ваше имя").fill("Тест E2E");
  await page.getByLabel("Телефон", { exact: true }).fill("+7 900 000-00-01");
  // Выбираем первую дату, где есть свободный интервал
  const dateButtons = page.locator("button[aria-pressed]").filter({ hasNotText: /\d{2}:\d{2}–/ }).filter({ hasNotText: /Самовывоз|Доставка/ });
  const n = await dateButtons.count();
  let picked = false;
  for (let i = 0; i < n && !picked; i++) {
    await dateButtons.nth(i).click();
    await page.waitForFunction(() => !document.body.innerText.includes("Загружаем интервалы"));
    const slot = page.getByRole("button", { name: /\d{2}:\d{2}–\d{2}:\d{2}/ }).and(page.locator(":enabled")).first();
    if (await slot.count()) {
      await slot.click();
      picked = true;
    }
  }
  expect(picked, "есть свободный интервал").toBe(true);
  await page.getByRole("checkbox", { name: /персональных данных/ }).check();
  await page.getByRole("button", { name: "Отправить на подтверждение" }).click();
  await expect(page).toHaveURL(/\/order\/[0-9a-f]{64}/, { timeout: 20_000 });
  await expect(page.getByText(/Н-\d{6}/).first()).toBeVisible();
  // Без подтверждения флориста кнопки оплаты нет
  await expect(page.getByRole("button", { name: /Оплатить/ })).toHaveCount(0);
});

test("вход сотрудника и открытие разделов", async ({ page }) => {
  const pw = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!pw, "E2E_ADMIN_PASSWORD не задан");
  await page.goto("/admin/login");
  await page.getByLabel("Логин").fill(process.env.E2E_ADMIN_LOGIN ?? "admin");
  await page.getByLabel("Пароль").fill(pw!);
  await page.getByRole("button", { name: /Войти/ }).click();
  await expect(page).toHaveURL(/\/admin$/);
  for (const p of ["/admin", "/admin/flowers", "/admin/ready", "/admin/products", "/admin/categories", "/admin/promotions", "/admin/delivery", "/admin/analytics", "/admin/staff", "/admin/settings", "/admin/notifications"]) {
    const r = await page.goto(p);
    expect(r?.status(), p).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  }
});

test("фирменный букет: выбор количества роз → корзина", async ({ page }) => {
  await page.goto("/#alenkiy");
  const sig = page.locator("#alenkiy");
  await sig.getByRole("button", { name: "25", exact: true }).click();
  await expect(sig.getByRole("button", { name: "25", exact: true })).toHaveAttribute("aria-pressed", "true");
  await sig.getByRole("button", { name: "В корзину" }).click();
  await sig.getByRole("link", { name: /В корзине/ }).click();
  await expect(page).toHaveURL(/\/cart/);
  await expect(page.getByText(/Аленький цветочек · 25 роз/).first()).toBeVisible();
});
