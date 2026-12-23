import { expect, test } from '@playwright/test';

// Установка сайта как приложения: манифест, значки, работа без сети и кнопка на стартовой странице.

test('манифест и значки позволяют установить приложение', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const url = new URL(href!, page.url());
  const manifest = await (await request.get(url.href)).json();
  expect(manifest).toMatchObject({ name: 'Герб семьи', display: 'standalone', start_url: './', scope: './' });
  const sizes = manifest.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes} ${i.purpose ?? 'any'}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const [src, width] of [...manifest.icons.map((i: { src: string; sizes: string }) => [new URL(i.src, url).href, parseInt(i.sizes)]), [new URL(touch!, page.url()).href, 180]]) {
    const res = await request.get(src as string);
    expect(res.ok(), src as string).toBe(true);
    expect((await res.body()).readUInt32BE(16), src as string).toBe(width);
  }
});

test('после первого открытия сайт работает без сети, включая скачивание', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Герб семьи' })).toBeVisible();
  await page.goto('./?lang=en');
  await expect(page.getByRole('heading', { name: 'Family crest' })).toBeVisible();
  await page.getByRole('button', { name: /Empty shield/ }).click();
  await page.getByRole('group', { name: 'Pictures for the crest' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  await page.getByRole('radio', { name: /PDF/ }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Download', exact: true }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
});

test('кнопка «Установить приложение» появляется, когда браузер это позволяет', async ({ page }) => {
  await page.goto('./');
  const button = page.getByRole('button', { name: 'Установить приложение' });
  await expect(page.getByRole('heading', { name: 'Герб семьи' })).toBeVisible();
  await expect(button).toHaveCount(0);
  await expect(page.getByText(/На экран «Домой»/)).toHaveCount(0);
  await page.evaluate(() => {
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        (window as unknown as { prompted: boolean }).prompted = true;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(e);
  });
  await button.click();
  expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  await expect(button).toHaveCount(0);
});

test('на iPhone вместо кнопки подсказка, а в установленном приложении её нет', async ({ browser, baseURL }) => {
  const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  for (const installed of [false, true]) {
    const context = await browser.newContext({ userAgent, baseURL });
    if (installed) await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Герб семьи' })).toBeVisible();
    await expect(page.getByText(/На экран «Домой»/)).toHaveCount(installed ? 0 : 1);
    await context.close();
  }
});

test('«О сайте»: про значения в PDF сказано у «Чистого листа», а не у «Пустого щита»', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'О сайте' }).click();
  const about = page.getByRole('dialog');
  const simple = await about.locator('p', { hasText: '«Пустой щит»' }).innerText();
  expect(simple).not.toMatch(/PDF|Значения/);
  await expect(about.locator('p', { hasText: '«Чистый лист»' })).toContainText(/значения символов.*PDF.*включить или выключить/);
});
