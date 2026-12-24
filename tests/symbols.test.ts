import { beforeAll, describe, expect, test } from 'vitest';
import { loadAll } from './helpers.ts';
import { CATALOG } from '../src/data/catalog.ts';
import { getSymbolPath } from '../src/data/symbols.ts';
import { EN_SYMBOLS } from '../src/i18n/dataEn.ts';
import { flatten } from '../src/render/pathgeom.ts';

beforeAll(loadAll);

describe('добавленные символы', () => {
  const wanted: [icon: string, name: string][] = [
    ['psi', 'Пси'],
    ['latin-cross', 'Крест'],
    ['wine-bottle', 'Бутылка вина'],
    ['footsteps', 'Следы'],
    ['boots', 'Ботинки'],
    ['peaked-cap', 'Военная фуражка'],
    ['ak47', 'Автомат'],
    ['colt-m1911', 'Пистолет'],
    ['headphones', 'Наушники'],
    ['music-note', 'Нота'],
  ];

  test.each(wanted)('%s есть в каталоге под названием «%s» и по-английски', (icon, name) => {
    expect(CATALOG.find((e) => e.icon === icon)?.name).toBe(name);
    expect(EN_SYMBOLS[icon]?.[0]).toBeTruthy();
    expect(getSymbolPath(icon)).toBeTruthy();
  });

  test.each(wanted)('контур %s лежит в квадрате 512 и занимает его не меньше чем наполовину', (icon) => {
    const points = flatten(getSymbolPath(icon) ?? '').flat();
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    expect(Math.min(...xs, ...ys)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...xs, ...ys)).toBeLessThanOrEqual(513);
    expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeGreaterThan(256);
  });
});
