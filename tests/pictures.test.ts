import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BY_ICON, CATALOG, CATEGORIES } from '../src/data/catalog.ts';
import { clearPictureSet, currentPictureSet, GROUP_COUNT, newPictureSet, nextPictureSet, pictureGroups } from '../src/model/pictures.ts';

const size = Math.floor(CATALOG.length / GROUP_COUNT);

describe('группы картинок простого режима', () => {
  test('четыре равные группы без повторов из всего каталога', () => {
    const groups = pictureGroups(1);
    expect(groups).toHaveLength(4);
    expect(groups.map((g) => g.length)).toEqual([size, size, size, size]);
    const all = groups.flat();
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((icon) => !BY_ICON[icon])).toEqual([]);
  });

  test('в каждой группе темы смешаны в тех же долях, что в каталоге', () => {
    for (const seed of [1, 2, 3, 99]) {
      for (const group of pictureGroups(seed)) {
        for (const { id } of CATEGORIES) {
          const share = CATALOG.filter((e) => e.cat === id).length / GROUP_COUNT;
          const got = group.filter((icon) => BY_ICON[icon]!.cat === id).length;
          expect(Math.abs(got - share), `${seed} ${id}`).toBeLessThan(4);
        }
      }
    }
  });

  test('темы перемешаны внутри группы, а не идут блоками', () => {
    const cats = pictureGroups(5)[0]!.map((icon) => BY_ICON[icon]!.cat);
    const changes = cats.filter((c, i) => i > 0 && c !== cats[i - 1]).length;
    expect(changes).toBeGreaterThan(cats.length / 2);
  });

  test('одно зерно даёт тот же порядок, разные — разный', () => {
    expect(pictureGroups(7)).toEqual(pictureGroups(7));
    expect(pictureGroups(7)).not.toEqual(pictureGroups(8));
  });
});

describe('какая группа показана', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  test('порядок запоминается на устройстве', () => {
    const first = currentPictureSet();
    expect(first.group).toBe(0);
    expect(currentPictureSet()).toEqual(first);
  });

  test('«Обновить список» идёт по группам по кругу с тем же перемешиванием', () => {
    const { seed } = currentPictureSet();
    const seen = Array.from({ length: GROUP_COUNT }, () => nextPictureSet());
    expect(seen.map((s) => s.group)).toEqual([1, 2, 3, 0]);
    expect(seen.every((s) => s.seed === seed)).toBe(true);
  });

  test('новый щит и стирание данных дают новое перемешивание', () => {
    const a = currentPictureSet();
    nextPictureSet();
    const b = newPictureSet();
    expect(b.group).toBe(0);
    expect(b.seed).not.toBe(a.seed);
    clearPictureSet();
    expect(data.size).toBe(0);
    expect(currentPictureSet().seed).not.toBe(b.seed);
  });

  test('испорченная запись заменяется новой, без хранилища сайт работает', () => {
    data.set('family-crest:pictures:v1', '{"seed":"x","group":99}');
    expect(currentPictureSet().group).toBe(0);
    vi.stubGlobal('localStorage', undefined);
    clearPictureSet();
    const s = currentPictureSet();
    expect(nextPictureSet()).toEqual({ seed: s.seed, group: 1 });
  });

  test('хранилище читается, но не принимает запись: список всё равно листается', () => {
    clearPictureSet();
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => undefined,
    });
    const { seed } = currentPictureSet();
    expect(nextPictureSet()).toEqual({ seed, group: 1 });
    expect(nextPictureSet()).toEqual({ seed, group: 2 });
  });
});
