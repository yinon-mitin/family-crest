import { expect, test, type Page } from '@playwright/test';

// Тема выбирается по настройке устройства. Проверяется читаемость: контраст всего видимого текста и значков.

/** Видимые подписи и значки, контраст которых с фоном под ними меньше 3 : 1. */
const unreadable = (page: Page) =>
  page.evaluate(() => {
    const rgba = (c: string) => {
      const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      return { r: m[0]!, g: m[1]!, b: m[2]!, a: m[3] ?? 1 };
    };
    const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const paper = (el: Element): ReturnType<typeof rgba> => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c.a > 0.5) return c;
      }
      return rgba(getComputedStyle(document.documentElement).backgroundColor);
    };
    const root = document.querySelector('[role="dialog"]') ?? document.body;
    const bad: string[] = [];
    for (const el of root.querySelectorAll('*')) {
      if (el.closest('svg.canvas, .thumb-box, .qr, .swatch, .sr, [disabled]')) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      const icon = el.tagName === 'path' && !el.closest('.ornaments, .logo, .brand, .thumb');
      if (!own && !icon) continue;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (!box.width || !box.height || style.visibility === 'hidden' || el.tagName === 'OPTION') continue;
      const ink = rgba(icon ? style.fill : style.color);
      if (ink.a === 0) continue;
      const [a, b] = [lum(ink), lum(paper(el))].sort((x, y) => y - x);
      const ratio = (a! + 0.05) / (b! + 0.05);
      if (ratio < 3) bad.push(`${el.tagName}.${el.getAttribute('class') ?? el.parentElement?.getAttribute('class')} «${el.textContent!.trim().slice(0, 30)}» ${ratio.toFixed(1)}`);
    }
    return [...new Set(bad)].slice(0, 12);
  });

const bodyColor = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1000) <= 900;

for (const scheme of ['light', 'dark'] as const) {
  test(`тема «${scheme}» берётся из настройки устройства, всё читается`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('./');
    expect(await bodyColor(page)).toBe(scheme === 'dark' ? 'rgb(21, 23, 30)' : 'rgb(248, 246, 240)');
    await page.locator('details.templates > summary').click();
    expect(await unreadable(page), 'старт').toEqual([]);
    await page.getByRole('button', { name: 'О сайте' }).click();
    expect(await unreadable(page), 'о сайте').toEqual([]);
    await page.keyboard.press('Escape');

    // простой редактор
    await page.getByRole('button', { name: /Пустой щит/ }).click();
    await page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button').first().click();
    expect(await unreadable(page), 'картинки').toEqual([]);
    // лист под гербом не меняется: герб выглядит так же, как в скачанном файле
    await expect(page.locator('svg.canvas')).toHaveCSS('background-color', 'rgb(244, 239, 226)');
    if (isMobile(page)) await page.getByRole('button', { name: 'Свойства', exact: true }).click();
    for (const s of await page.locator('details.optional > summary').all()) await s.click();
    expect(await unreadable(page), 'свойства').toEqual([]);
    await page.getByRole('button', { name: 'Скачать', exact: true }).first().click();
    await page.getByRole('radio', { name: /PDF/ }).click();
    expect(await unreadable(page), 'экспорт').toEqual([]);
    await page.keyboard.press('Escape');

    // полный редактор
    await page.goto('./');
    await page.getByRole('button', { name: /Чистый лист/ }).click();
    if (isMobile(page)) await page.getByRole('button', { name: 'Добавить', exact: true }).click();
    await page.getByRole('button', { name: 'Добавить щит' }).click();
    for (const tab of ['Щит', 'Животные', 'Орнаменты', 'Текст']) {
      if (isMobile(page)) await page.getByRole('button', { name: 'Добавить', exact: true }).click();
      await page.getByRole('tab', { name: tab }).click();
      expect(await unreadable(page), tab).toEqual([]);
    }
    await page.getByRole('tab', { name: 'Животные' }).click();
    await page.getByRole('button', { name: 'Лев', exact: true }).click();
    if (isMobile(page)) await page.getByRole('button', { name: 'Свойства', exact: true }).click();
    expect(await unreadable(page), 'свойства символа').toEqual([]);
    if (isMobile(page)) await page.getByRole('button', { name: 'Слои', exact: true }).click();
    expect(await unreadable(page), 'слои').toEqual([]);
    await page.getByText('Файл', { exact: true }).click();
    expect(await unreadable(page), 'меню').toEqual([]);
  });
}

test('тема меняется вслед за устройством без перезагрузки', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  const light = await bodyColor(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await bodyColor(page)).not.toBe(light);
});
