import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1000) <= 900;

async function openBlank(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Чистый лист/ }).click();
  await expect(page.locator('svg.canvas')).toBeVisible();
}

/** Шаблоны на стартовой странице спрятаны в раскрывающийся список. */
async function openTemplates(page: Page) {
  await page.locator('details.templates > summary').click();
}

async function openSimple(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Пустой щит/ }).click();
  await expect(page.locator('svg.canvas')).toBeVisible();
}

/** Герб, изменённый последним, из истории на устройстве. */
async function autosaved(page: Page) {
  await page.waitForTimeout(700);
  return page.evaluate(() => JSON.parse(localStorage.getItem('family-crest:history:v1') ?? '[]')[0]?.doc ?? null);
}

async function addSymbol(page: Page, name: string) {
  if (isMobile(page)) await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await page.getByRole('tab', { name: 'Символы' }).click();
  await page.getByLabel('Поиск символов').fill(name);
  await page.getByRole('button', { name, exact: true }).first().click();
}

test('стартовый экран: шаблоны открываются и редактор не пишет ошибок', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Герб семьи' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Классический щит/ })).toBeHidden(); // шаблоны свёрнуты
  await openTemplates(page);
  for (const name of ['Классический щит', 'Четыре опоры', 'Две линии рода', 'Медальон', 'Дерево рода', 'Небо и море', 'Три поколения', 'Наш путь']) {
    await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }
  await page.getByRole('button', { name: /Четыре опоры/ }).click();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(7);
  expect(errors).toEqual([]);
});

test('чистый лист: добавление, перетаскивание, отмена, автосохранение и восстановление', async ({ page }) => {
  await openBlank(page);
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(0);
  await addSymbol(page, 'Лев');
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(1);

  const sym = page.locator('svg.canvas [data-id]').first();
  const before = await sym.boundingBox();
  const c = { x: before!.x + before!.width / 2, y: before!.y + before!.height / 2 };
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y + 40, { steps: 6 });
  await page.mouse.up();
  const after = await sym.boundingBox();
  expect(after!.x).toBeGreaterThan(before!.x + 30);
  expect(after!.y).toBeGreaterThan(before!.y + 20);

  await page.getByRole('button', { name: /Отменить/ }).click();
  const undone = await sym.boundingBox();
  expect(Math.abs(undone!.x - before!.x)).toBeLessThan(2);

  const saved = await autosaved(page);
  expect(saved.layers).toHaveLength(1);
  expect(saved.layers[0].symbol).toBe('lion');

  await page.reload();
  await page.getByRole('button', { name: /Продолжить/ }).click();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(1);
});

test('ручка масштаба и поворота меняют слой', async ({ page }) => {
  test.skip(isMobile(page), 'на телефоне масштаб меняется щипком, ручки проверяются на компьютере');
  await openBlank(page);
  await addSymbol(page, 'Дуб');
  const sym = page.locator('svg.canvas [data-id]').first();
  const box = (await sym.boundingBox())!;
  // на пустом холсте символ добавляется со смещением, поэтому выбираем его явно
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const scaleHandle = page.locator('svg.canvas [data-handle="scale"]').last();
  const h = (await scaleHandle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + 80, h.y + h.height / 2 + 80, { steps: 8 });
  await page.mouse.up();
  const rot = page.locator('svg.canvas [data-handle="rotate"]').last();
  const r = (await rot.boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width / 2 + 120, r.y + r.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
  const saved = await autosaved(page);
  expect(saved.layers[0].scale).toBeGreaterThan(1.2);
  expect(Math.abs(saved.layers[0].rotation)).toBeGreaterThan(10);
});

test('привязка к полям: символ встаёт в поле, перетаскивание открепляет, освободившееся поле занимает следующий', async ({ page }) => {
  test.skip(isMobile(page), 'перетаскивание мышью проверяется на компьютере');
  await openBlank(page);
  await page.getByRole('tab', { name: 'Щит' }).click();
  await page.getByRole('button', { name: 'Добавить щит' }).click();
  await addSymbol(page, 'Лев');
  const symbolsOf = async () => (await autosaved(page)).layers.filter((l: { kind: string }) => l.kind === 'symbol');
  let symbols = await symbolsOf();
  expect(symbols[0].slot).toBeDefined();

  const lion = page.locator('svg.canvas [data-id]').nth(1);
  const b = (await lion.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 5, b.y + b.height / 2 + 160, { steps: 8 });
  await page.mouse.up();
  symbols = await symbolsOf();
  expect(symbols[0].slot).toBeUndefined();
  expect(symbols[0].y).toBeGreaterThan(700);

  await addSymbol(page, 'Дуб');
  symbols = await symbolsOf();
  expect(symbols[1].slot).toBeDefined(); // поле освободилось, дуб встал в него
});

test('никаких внешних запросов', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
  });
  await page.goto('./');
  await openTemplates(page);
  await page.getByRole('button', { name: /Медальон/ }).click();
  await page.waitForTimeout(500);
  expect(external).toEqual([]);
});

test('экспорт в SVG, PNG и PDF', async ({ page }) => {
  test.skip(isMobile(page), 'экспорт проверяется на компьютере');
  await page.goto('./');
  await openTemplates(page);
  await page.getByRole('button', { name: /Классический щит/ }).click();
  await page.getByPlaceholder('Название семьи (для PDF)').fill('Ивановы');
  // заметка попадёт в PDF
  const lion = page.locator('svg.canvas [data-id]').nth(2);
  const lb = (await lion.boundingBox())!;
  await page.mouse.click(lb.x + lb.width / 2, lb.y + lb.height / 2);
  await page.getByPlaceholder(/Что для вас значит/).fill('Мы всегда держимся вместе');
  const dir = mkdtempSync(join(tmpdir(), 'gerb-'));

  const grab = async (format: 'PNG' | 'PDF' | 'SVG', ext: string) => {
    await page.getByRole('button', { name: 'Скачать', exact: true }).first().click();
    await page.getByRole('radio', { name: new RegExp(format) }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()]);
    expect(dl.suggestedFilename()).toBe(`gerb-Ивановы${format === 'PNG' ? '-2048' : ''}.${ext}`);
    const path = join(dir, dl.suggestedFilename());
    await dl.saveAs(path);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    return path;
  };

  const svg = readFileSync(await grab('SVG', 'svg'), 'utf8');
  expect(svg).toContain('<svg');
  expect(svg).not.toMatch(/<text|<image|<foreignObject|<filter|<pattern/);
  expect(svg).toContain('game-icons.net');

  const png = readFileSync(await grab('PNG', 'png'));
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(2048);
  expect(png.readUInt32BE(20)).toBe(2458);

  const pdfPath = await grab('PDF', 'pdf');
  const info = execFileSync('pdfinfo', [pdfPath]).toString();
  expect(info).toMatch(/Pages:\s+2/);
  expect(info).toMatch(/A4/);
  const out = join(dir, 'p');
  execFileSync('pdftoppm', ['-r', '50', '-png', pdfPath, out]);
  const p1 = readFileSync(`${out}-1.png`);
  const p2 = readFileSync(`${out}-2.png`);
  expect(p1.length).toBeGreaterThan(8000); // страницы не пустые
  expect(p2.length).toBeGreaterThan(5000);
  writeFileSync(join(dir, 'where.txt'), dir);
});

test('на телефоне панели переключаются, холст виден', async ({ page }) => {
  test.skip(!isMobile(page), 'только телефон');
  await openBlank(page);
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить щит' }).or(page.getByRole('tab', { name: 'Щит' })).first().click();
  await expect(page.locator('svg.canvas')).toBeVisible();
  const box = (await page.locator('svg.canvas').boundingBox())!;
  expect(box.width).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Слои', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Слои' })).toBeVisible();
});

test('стереть мои данные очищает хранилище', async ({ page }) => {
  await openBlank(page);
  await addSymbol(page, 'Дуб');
  expect(await autosaved(page)).not.toBeNull();
  page.once('dialog', (d) => d.accept());
  await page.goto('./');
  await page.getByRole('button', { name: 'Стереть мои данные' }).click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => localStorage.getItem('family-crest:history:v1'))).toBeNull();
});

test('английский интерфейс: переключение, запоминание, подписи и экспорт', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'English' }).click();

  await expect(page.getByRole('heading', { name: 'Family crest' })).toBeVisible();
  await openTemplates(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Family crest');
  for (const name of ['Classic shield', 'Four pillars', 'Two family lines', 'Medallion', 'Family tree', 'Sky and sea', 'Three generations', 'Our path']) {
    await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }
  expect(await page.locator('body').innerText()).not.toMatch(/[А-Яа-яЁё]/);

  // выбор запоминается
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Family crest' })).toBeVisible();

  await openTemplates(page);
  await page.getByRole('button', { name: /Classic shield/ }).click();
  await expect(page.locator('svg.canvas')).toBeVisible();
  await page.getByPlaceholder('Family name (for the PDF)').fill('Ivanov');
  if (isMobile(page)) await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('tab', { name: 'Animals' }).click();
  await expect(page.getByRole('button', { name: 'Lion', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Symbols' }).click();
  await page.getByLabel('Search symbols').fill('anchor');
  await expect(page.getByRole('button', { name: 'Anchor', exact: true }).or(page.getByRole('button', { name: 'Fleet', exact: true })).first()).toBeVisible();

  if (!isMobile(page)) {
    await page.getByRole('button', { name: 'Download', exact: true }).first().click();
    await page.getByRole('radio', { name: /SVG/ }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Download', exact: true }).click()]);
    expect(dl.suggestedFilename()).toBe('family-crest-Ivanov.svg');
    const dir = mkdtempSync(join(tmpdir(), 'crest-'));
    await dl.saveAs(join(dir, 'c.svg'));
    const svg = readFileSync(join(dir, 'c.svg'), 'utf8');
    expect(svg).toContain('The Ivanov family crest');
    expect(svg).toContain('Icons: game-icons.net');
    expect(svg).not.toMatch(/[А-Яа-яЁё]/);
  }

  // обратно на русский: интерфейс снова русский; в редакторе язык лежит в меню «Файл»
  await page.locator('header.topbar summary', { hasText: 'File' }).click();
  await page.getByRole('button', { name: 'Русский' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByPlaceholder('Название семьи (для PDF)')).toBeVisible();
  expect(errors).toEqual([]);
});

test('простой режим: пустой щит, одна сетка картинок без категорий, значение после нажатия на герб', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await openSimple(page);

  // нет категорий, поиска, названия семьи и выбора цвета
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByLabel('Поиск символов')).toHaveCount(0);
  await expect(page.getByPlaceholder('Название семьи (для PDF)')).toHaveCount(0);
  await expect(page.getByText('Рабочие сферы')).toHaveCount(0);
  const pics = page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button');
  expect(await pics.count()).toBeGreaterThanOrEqual(50);
  // на экране нет названий, только картинки
  expect(await pics.first().innerText()).toBe('');

  // щит уже есть, его нельзя выделить
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(1);
  const shieldBox = (await page.locator('svg.canvas [data-id]').first().boundingBox())!;
  await page.mouse.click(shieldBox.x + 20, shieldBox.y + 40);
  await expect(page.locator('svg.canvas [data-handle]')).toHaveCount(0);

  // выбор картинок: символы появляются на гербе
  await pics.nth(0).click();
  await pics.nth(1).click();
  await pics.nth(2).click();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(4);
  const saved = await autosaved(page);
  expect(saved.simple).toBe(true);
  expect(saved.layers.filter((l: { kind: string }) => l.kind === 'symbol')).toHaveLength(3);

  // выбор символа на гербе открывает его свойства, но без толкования
  if (isMobile(page)) await page.getByRole('button', { name: 'Картинки', exact: true }).click();
  const first = page.locator('svg.canvas [data-id]').nth(1);
  const b = (await first.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.getByRole('button', { name: 'Удалить', exact: true })).toBeVisible();
  await expect(page.getByText(/Может означать/)).toHaveCount(0);

  // удаление
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(3);

  // после перезагрузки «Продолжить» открывает тот же простой режим
  await autosaved(page); // автосохранение откладывается на доли секунды
  await page.reload();
  await page.getByRole('button', { name: /Продолжить/ }).click();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(3);
  await expect(page.getByRole('tab')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('простой режим: PNG скачивается без выбора фона', async ({ page }) => {
  test.skip(isMobile(page), 'экспорт проверяется на компьютере');
  await openSimple(page);
  await page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Скачать', exact: true }).first().click();
  await expect(page.getByLabel('Фон', { exact: true })).toHaveCount(0); // «Фонарь» среди картинок не в счёт
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.png$/);
});

test('простой режим: картинку можно перетащить на щит, клик по-прежнему кладёт её сам', async ({ page }) => {
  test.skip(isMobile(page), 'перетаскивание мышью проверяется на компьютере');
  await openSimple(page);
  const pics = page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button');
  const canvas = (await page.locator('svg.canvas').boundingBox())!;
  const target = { x: canvas.x + canvas.width * 0.3, y: canvas.y + canvas.height * 0.3 };
  const src = (await pics.nth(2).boundingBox())!;
  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await expect(page.locator('.drag-ghost')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.drag-ghost')).toHaveCount(0);
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2); // щит и один символ, без дубля от click
  const sym = (await autosaved(page)).layers.find((l: { kind: string }) => l.kind === 'symbol');
  expect(sym.x).toBeGreaterThan(250);
  expect(sym.x).toBeLessThan(450); // лёг туда, куда бросили, а не в центр
  expect(sym.y).toBeLessThan(500);

  // бросили мимо холста: ничего не добавилось
  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  await page.mouse.move(src.x + 5, src.y + 120, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2);

  await pics.nth(5).click();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(3);
});

test('простой режим: цвета необязательны, свёрнуты и меняют щит и символ', async ({ page }) => {
  await openSimple(page);
  await expect(page.locator('details.optional[open]')).toHaveCount(0);
  await page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button').first().click();
  if (isMobile(page)) await page.getByRole('button', { name: 'Свойства', exact: true }).click();
  await page.locator('details.optional > summary', { hasText: 'Цвет символа' }).click();
  await page.getByRole('group', { name: 'Цвет символа' }).getByRole('button', { name: 'Червлень' }).click();
  await page.locator('details.optional > summary', { hasText: 'Цвет щита' }).click();
  await page.getByRole('group', { name: 'Цвет щита' }).getByRole('button', { name: 'Лазурь' }).click();
  const saved = await autosaved(page);
  expect(saved.layers.find((l: { kind: string }) => l.kind === 'symbol').color).toBe('#b3282d');
  expect(saved.layers.find((l: { kind: string }) => l.kind === 'shield').fields[0].color).toBe('#2c5aa0');
});

test('простой режим на телефоне: быстрый свайп прокручивает сетку, удержание и движение перетаскивает картинку', async ({ page }) => {
  test.skip(!isMobile(page), 'только телефон');
  await openSimple(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y! }] });
  const grid = page.locator('.left');
  const pics = page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button');
  const src = (await pics.nth(1).boundingBox())!;
  const sx = src.x + src.width / 2;
  const sy = src.y + src.height / 2;

  // быстрый свайп вверх: сетка прокручивается, ничего не перетаскивается и не добавляется
  await touch('touchStart', sx, sy);
  for (let i = 1; i <= 6; i++) await touch('touchMove', sx, sy - i * 20);
  await touch('touchEnd');
  await expect(page.locator('.drag-ghost')).toHaveCount(0);
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(1);
  expect(await grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
  await page.waitForTimeout(1500); // даём инерции прокрутки закончиться
  await grid.evaluate((el) => (el.scrollTop = 0));

  // удержание, затем движение к щиту: картинка ложится туда, где отпустили палец (с поправкой на «призрак» над пальцем)
  const canvas = (await page.locator('svg.canvas').boundingBox())!;
  const tx = canvas.x + canvas.width * 0.5;
  const ty = canvas.y + canvas.height * 0.5 + 64;
  await touch('touchStart', sx, sy);
  await page.waitForTimeout(400);
  await expect(page.locator('.drag-ghost')).toBeVisible();
  for (let i = 1; i <= 10; i++) await touch('touchMove', sx + ((tx - sx) * i) / 10, sy + ((ty - sy) * i) / 10);
  expect(await grid.evaluate((el) => el.scrollTop)).toBe(0); // страница при перетаскивании не прокручивается
  await touch('touchEnd');
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2);
  const sym = (await autosaved(page)).layers.find((l: { kind: string }) => l.kind === 'symbol');
  expect(Math.abs(sym.x - 500)).toBeLessThan(80);
  expect(Math.abs(sym.y - 590)).toBeLessThan(120);
});

test('QR-код: герб переходит на другое устройство по ссылке без сервера', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openSimple(page);
  const pics = page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button');
  await pics.nth(0).click();
  await pics.nth(5).click();
  await autosaved(page);
  const before = await autosaved(page);

  await page.getByRole('button', { name: 'Поделиться', exact: true }).click();
  await expect(page.getByRole('img', { name: 'QR-код со ссылкой на герб' })).toBeVisible();
  await page.getByRole('button', { name: 'Скопировать ссылку' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toContain('#c=');

  // «телефон»: другой контекст без сохранённых данных
  const phone = await page.context().browser()!.newContext({ viewport: { width: 412, height: 800 } });
  const p2 = await phone.newPage();
  p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(url);
  await expect(p2.locator('svg.canvas')).toBeVisible();
  await expect(p2.locator('svg.canvas [data-id]')).toHaveCount(3);
  expect(p2.url()).not.toContain('#c=');
  const after = await autosaved(p2);
  expect(after.simple).toBe(true);
  expect(after.layers.filter((l: { kind: string }) => l.kind === 'symbol').map((l: { symbol: string }) => l.symbol)).toEqual(
    before.layers.filter((l: { kind: string }) => l.kind === 'symbol').map((l: { symbol: string }) => l.symbol),
  );
  await phone.close();
  expect(errors).toEqual([]);
});

test('«Поделиться» — кнопка на верхней панели в обоих редакторах', async ({ page }) => {
  for (const open of [openSimple, openBlank]) {
    await open(page);
    await page.locator('header.topbar').getByRole('button', { name: 'Поделиться', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click();
    // кнопка не выезжает за край экрана
    const box = (await page.locator('header.topbar').getByRole('button', { name: 'Поделиться', exact: true }).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    // подпись видна на кнопке, а панель на телефоне остаётся в одну строку
    const share = page.locator('header.topbar').getByRole('button', { name: 'Поделиться', exact: true });
    const look = await share.evaluate((el) => ({ ink: getComputedStyle(el).color, paper: getComputedStyle(el).backgroundColor }));
    expect(look.ink).not.toBe(look.paper);
    // системные шрифты на телефонах и на сервере сборки шире: разрядка даёт тот же запас на любой машине
    if (isMobile(page)) await page.addStyleTag({ content: '.topbar .btn { letter-spacing: 0.1em }' });
    for (const width of isMobile(page) ? [412, 360] : [1360]) {
      await page.setViewportSize({ width, height: 800 });
      const rows = await page.locator('header.topbar').locator('button.btn, summary.btn').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(Math.max(...rows) - Math.min(...rows), `${width}px`).toBeLessThan(10);
      // поле названия семьи (в полном редакторе) не сжато кнопками
      const family = page.getByPlaceholder('Название семьи (для PDF)');
      if (await family.count()) expect((await family.boundingBox())!.width, `${width}px`).toBeGreaterThan(180);
    }
    await page.getByText('Файл', { exact: true }).click();
    await expect(page.locator('.menu-list').getByRole('button', { name: /Поделиться|QR/ })).toHaveCount(0);
  }
});

test('простой режим: PDF из одной страницы, без галочки про значения', async ({ page }) => {
  test.skip(isMobile(page), 'экспорт проверяется на компьютере');
  await openSimple(page);
  await page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Скачать', exact: true }).first().click();
  await page.getByRole('radio', { name: /PDF/ }).click();
  await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('dialog').getByText(/значения|рассказ/)).toHaveCount(0);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()]);
  const path = join(mkdtempSync(join(tmpdir(), 'gerb-')), 'g.pdf');
  await dl.saveAs(path);
  expect(execFileSync('pdfinfo', [path]).toString()).toMatch(/Pages:\s+1/);
});

test('простой режим: «Обновить список» листает четыре группы, перезагрузка сохраняет порядок, новый щит перемешивает', async ({ page }) => {
  await openSimple(page);
  const pics = page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button');
  // сравниваем по контуру: у двух разных картинок («Перо») одинаковое название
  const names = () => pics.evaluateAll((els) => els.map((e) => e.querySelector('path')!.getAttribute('d')));
  const refresh = page.getByRole('button', { name: 'Обновить список' });
  const first = await names();
  expect(first.length).toBeGreaterThanOrEqual(60);
  await pics.first().click();

  const seen = new Set(first);
  for (let i = 2; i <= 4; i++) {
    await refresh.click();
    await expect(page.getByText(`${i} из 4`)).toBeVisible();
    for (const n of await names()) seen.add(n);
  }
  expect(seen.size).toBe(first.length * 4); // группы не пересекаются
  await refresh.click();
  expect(await names()).toEqual(first);
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2); // картинка на щите осталась

  // после прокрутки кнопка остаётся на виду
  await page.locator('.left').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(refresh).toBeInViewport();
  await refresh.click();
  expect(await page.locator('.left').evaluate((el) => el.scrollTop)).toBe(0);
  const second = await names();

  await autosaved(page);
  await page.reload();
  await page.getByRole('button', { name: /Продолжить/ }).click();
  expect(await names()).toEqual(second);

  await page.reload();
  await page.getByRole('button', { name: /Пустой щит/ }).click();
  await expect(page.getByText('1 из 4')).toBeVisible();
  expect(await names()).not.toEqual(first);
});

test('простой режим: надпись свёрнута, появляется на щите и убирается', async ({ page }) => {
  await openSimple(page);
  if (isMobile(page)) await page.getByRole('button', { name: 'Свойства', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Надпись или девиз' });
  await expect(input).toBeHidden();
  await page.locator('details.optional > summary', { hasText: 'Надпись или девиз' }).click();
  await input.pressSequentially('Мы вместе');
  await expect(input).toBeFocused();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2);
  expect((await autosaved(page)).layers[1]).toMatchObject({ kind: 'text', text: 'Мы вместе' });

  // нажатие на ленту открывает поле с текстом и кнопку удаления
  const ribbon = (await page.locator('svg.canvas [data-id]').nth(1).boundingBox())!;
  await page.mouse.click(ribbon.x + ribbon.width / 2, ribbon.y + ribbon.height / 2);
  await expect(input).toHaveValue('Мы вместе');
  await input.fill('');
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(1);
});

test('меню «Файл» закрывается нажатием вне него и по Escape', async ({ page }) => {
  for (const open of [openSimple, openBlank]) {
    await open(page);
    const menu = page.locator('details.menu');
    const summary = page.getByText('Файл', { exact: true });
    for (const outside of [page.locator('svg.canvas'), page.locator('header.topbar .brand svg').first()]) {
      await summary.click();
      await expect(menu).toHaveAttribute('open', '');
      // нажатие внутри меню его не закрывает раньше времени
      await page.locator('.menu-list').dispatchEvent('pointerdown', { bubbles: true });
      await expect(menu).toHaveAttribute('open', '');
      // нижний угол холста: на телефоне раскрытое меню закрывает его верх
      if (await outside.getAttribute('class') === 'canvas') await outside.click({ position: { x: 5, y: (await outside.boundingBox())!.height - 5 } });
      else await outside.dispatchEvent('pointerdown', { bubbles: true });
      await expect(menu).not.toHaveAttribute('open');
    }
    await summary.click();
    await page.keyboard.press('Escape');
    await expect(menu).not.toHaveAttribute('open');
    // пункт меню по-прежнему срабатывает
    await summary.click();
    await page.locator('.menu-list').getByRole('button', { name: 'О сайте' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(menu).not.toHaveAttribute('open');
  }
});

test('элемент, целиком вытащенный за край холста, удаляется; «Отменить» возвращает его на место', async ({ page }) => {
  await openSimple(page);
  const symbols = page.locator('svg.canvas [data-id]');
  await page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button').first().click();
  await expect(symbols).toHaveCount(2);
  const before = (await autosaved(page)).layers[1];
  const canvas = (await page.locator('svg.canvas').boundingBox())!;
  const drag = async (toX: number) => {
    const b = (await symbols.nth(1).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(toX, b.y + b.height / 2, { steps: 8 });
    // пауза перед отпусканием не должна разбивать отмену на два шага
    await page.waitForTimeout(1200);
    await page.mouse.up();
  };

  // наполовину за краем: остаётся
  await drag(canvas.x);
  await expect(symbols).toHaveCount(2);
  await page.getByRole('button', { name: /Отменить/ }).click();

  // целиком за краем: удаляется
  await drag(Math.max(1, canvas.x - canvas.width * 0.15));
  await expect(symbols).toHaveCount(1);
  await expect(page.getByRole('status')).toContainText('Убрано');
  await page.getByRole('button', { name: /Отменить/ }).click();
  await expect(symbols).toHaveCount(2);
  const after = (await autosaved(page)).layers[1];
  expect([after.x, after.y]).toEqual([before.x, before.y]);
});

test('окно закрывается по Escape сразу, как только появилось', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'О сайте' })).toBeVisible();
  // клавиша приходит в тот же миг, когда окно появилось на странице
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        new MutationObserver((_, observer) => {
          if (!document.querySelector('[role="dialog"]')) return;
          observer.disconnect();
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
          resolve();
        }).observe(document.body, { childList: true, subtree: true });
        [...document.querySelectorAll('button')].find((b) => b.textContent!.includes('О сайте'))!.click();
      }),
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('«Очистить» начинает герб сначала в обоих редакторах, «Отменить» возвращает', async ({ page }) => {
  const layers = page.locator('svg.canvas [data-id]');
  const clear = page.getByRole('button', { name: 'Очистить', exact: true });
  await openSimple(page);
  await expect(clear).toBeDisabled();
  await expect(layers).toHaveCount(1);
  await page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button').first().click();
  await expect(layers).toHaveCount(2);
  await clear.click();
  await expect(layers).toHaveCount(1);
  await expect(page.getByRole('status')).toContainText('Герб очищен');
  await page.getByRole('button', { name: /Отменить/ }).click();
  await expect(layers).toHaveCount(2);

  await openBlank(page);
  if (isMobile(page)) await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить щит' }).click();
  await expect(layers).toHaveCount(1);
  await clear.click();
  await expect(layers).toHaveCount(0);
  await expect(clear).toBeDisabled();

  // на узком телефоне кнопки над холстом стоят в одну строку
  if (isMobile(page)) await page.setViewportSize({ width: 360, height: 740 });
  const tops = await page.locator('.stagebar button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops).toHaveLength(3);
  expect(new Set(tops).size).toBe(1);
  // самый узкий телефон и широкий системный шрифт: кнопки не уезжают за край
  if (isMobile(page)) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: '.stagebar .btn { letter-spacing: 0.16em; font-family: "DejaVu Sans", Verdana, sans-serif }' });
    const right = await page.locator('.stagebar button').evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().right)));
    expect(right).toBeLessThanOrEqual(320);
  }
});

test('«Скачать» выглядит как меню «Файл» в светлой и тёмной теме', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await openSimple(page);
    const look = (el: Element) => {
      const s = getComputedStyle(el);
      return [s.backgroundColor, s.color, s.borderTopColor];
    };
    const file = await page.locator('header.topbar summary.btn').evaluate(look);
    await expect.poll(() => page.locator('header.topbar').getByRole('button', { name: 'Скачать', exact: true }).evaluate(look)).toEqual(file);
  }
});

test('история: гербы копятся на стартовой странице, открываются и удаляются', async ({ page }) => {
  await openSimple(page);
  const pics = page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button');
  await pics.nth(0).click();
  await page.goto('./');
  await page.getByRole('button', { name: /Чистый лист/ }).click();
  await addSymbol(page, 'Дуб');
  await autosaved(page);
  await page.reload();

  const list = page.locator('details.history');
  await expect(list.locator('summary')).toHaveText('Мои гербы: 2 из 9');
  await list.locator('summary').click();
  const cards = list.locator('.history-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText('Чистый лист');
  await expect(cards.nth(1)).toContainText('Пустой щит');

  // старый герб открывается в своём режиме и меняется на месте
  await cards.nth(1).locator('button.card-btn').click();
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2);
  await expect(page.getByRole('tab')).toHaveCount(0);

  await page.goto('./');
  await list.locator('summary').click();
  page.once('dialog', (d) => d.accept());
  await cards.nth(0).getByRole('button', { name: 'Удалить герб' }).click();
  await expect(cards).toHaveCount(1);
  await expect(list.locator('summary')).toHaveText('Мои гербы: 1 из 9');
});

test('история: ссылка добавляет герб к уже имеющимся без вопроса, и в открытой вкладке тоже', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const dialogs: string[] = [];
  page.on('dialog', (d) => (dialogs.push(d.message()), void d.dismiss()));
  await openSimple(page);
  const pics = page.getByRole('group', { name: 'Картинки для герба' }).getByRole('button');
  await pics.nth(0).click();
  await page.getByRole('button', { name: 'Поделиться', exact: true }).click();
  await page.getByRole('button', { name: 'Скопировать ссылку' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.keyboard.press('Escape');
  await pics.nth(1).click(); // свой герб уже отличается от отправленного
  await autosaved(page);

  // ссылка вставлена в адресную строку той же вкладки
  await page.evaluate((hash) => (location.hash = hash), new URL(url).hash);
  await expect(page.getByRole('status')).toContainText('добавлен в историю');
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2);
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('family-crest:history:v1')!).length);
  expect(await count()).toBe(2);
  expect(dialogs).toEqual([]);

  // та же ссылка при заходе на сайт не создаёт копию
  await page.goto('about:blank');
  await page.goto(url);
  await expect(page.locator('svg.canvas [data-id]')).toHaveCount(2);
  expect(await count()).toBe(2);
});

test('надпись: положение над щитом или под ним и перенос вручную', async ({ page }) => {
  await openSimple(page);
  if (isMobile(page)) await page.getByRole('button', { name: 'Свойства', exact: true }).click();
  await page.locator('details.optional > summary', { hasText: 'Надпись или девиз' }).click();
  const side = page.getByRole('group', { name: 'Положение надписи' });
  await expect(side.getByRole('button', { name: 'Под щитом' })).toHaveAttribute('aria-pressed', 'true');
  await side.getByRole('button', { name: 'Над щитом' }).click();
  await page.getByRole('textbox', { name: 'Надпись или девиз' }).fill('Мы вместе');
  const top = async () => (await autosaved(page)).layers[1].y as number;
  expect(await top()).toBeLessThan(200);
  await side.getByRole('button', { name: 'Под щитом' }).click();
  expect(await top()).toBe(1100);

  // ленту по-прежнему можно перетащить
  const ribbon = page.locator('svg.canvas [data-id]').nth(1);
  const b = (await ribbon.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y - 80, { steps: 6 });
  await page.mouse.up();
  expect(await top()).toBeLessThan(1050);

  // в полном редакторе тот же выбор есть в свойствах надписи
  await page.goto('./');
  await openTemplates(page);
  await page.getByRole('button', { name: /Классический щит/ }).click();
  if (isMobile(page)) await page.getByRole('button', { name: 'Слои', exact: true }).click();
  await page.locator('.layers-panel').getByRole('button', { name: /Наш девиз/ }).first().click();
  if (isMobile(page)) await page.getByRole('button', { name: 'Свойства', exact: true }).click();
  await side.getByRole('button', { name: 'Над щитом' }).click();
  await expect(side.getByRole('button', { name: 'Над щитом' })).toHaveAttribute('aria-pressed', 'true');
});

test('язык переключается в меню «Файл», на верхней панели переключателя нет', async ({ page }) => {
  await openSimple(page);
  await expect(page.locator('header.topbar > .lang-switch')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'English' })).toBeHidden();
  await page.locator('header.topbar summary', { hasText: 'Файл' }).click();
  await expect(page.locator('.menu-list')).toContainText('Язык');
  // меню целиком на экране и на узком телефоне
  if (isMobile(page)) await page.setViewportSize({ width: 360, height: 740 });
  const menu = (await page.locator('.menu-list').boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('header.topbar summary', { hasText: 'File' })).toBeVisible();

  // кнопки справа и в одну строку даже без переключателя
  if (isMobile(page)) await page.setViewportSize({ width: 360, height: 740 });
  const boxes = await page.locator('header.topbar').locator('button.btn, summary.btn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1);
  expect(Math.max(...boxes.map((b) => b.right))).toBeGreaterThan(page.viewportSize()!.width - 20);
});

