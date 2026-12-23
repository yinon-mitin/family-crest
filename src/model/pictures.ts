/**
 * Картинки простого режима «Пустой щит». Весь каталог перемешивается по-своему на каждом устройстве
 * и делится на равные группы; кнопка «Обновить список» показывает следующую.
 * Темы распределяются поровну, чтобы не выпала группа из одних инструментов.
 * Хранится только зерно перемешивания и номер группы.
 */
import { CATALOG, CATEGORIES } from '../data/catalog.ts';

export const GROUP_COUNT = 4;
const KEY = 'family-crest:pictures:v1';

export interface PictureSet {
  seed: number;
  group: number;
}

/** Генератор mulberry32: одно и то же зерно даёт тот же порядок. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], random: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

export function pictureGroups(seed: number): string[][] {
  const random = rng(seed);
  const groups = Array.from({ length: GROUP_COUNT }, (): string[] => []);
  // темы раздаются по кругу одна за другой, поэтому каждая делится между группами почти поровну
  const deck = CATEGORIES.flatMap(({ id }) => shuffle(CATALOG.filter((e) => e.cat === id).map((e) => e.icon), random));
  deck.forEach((icon, i) => groups[i % GROUP_COUNT]!.push(icon));
  // остаток от деления не показывается до следующего перемешивания
  const size = Math.floor(deck.length / GROUP_COUNT);
  return groups.map((g) => shuffle(g.slice(0, size), random));
}

// ---------- что показано на этом устройстве ----------

/** Копия в памяти: сайт работает и тогда, когда хранилище закрыто. */
let memory: PictureSet | null = null;

function read(): PictureSet | null {
  try {
    const raw = localStorage.getItem(KEY);
    // записи нет: либо первый визит, либо хранилище не принимает запись
    if (raw === null) return memory;
    const v = JSON.parse(raw) as PictureSet | null;
    if (v && Number.isInteger(v.seed) && Number.isInteger(v.group) && v.group >= 0 && v.group < GROUP_COUNT) return { seed: v.seed, group: v.group };
    return null;
  } catch {
    return memory;
  }
}

function write(set: PictureSet): PictureSet {
  memory = set;
  try {
    localStorage.setItem(KEY, JSON.stringify(set));
  } catch {
    /* см. выше */
  }
  return set;
}

export const newPictureSet = (): PictureSet => write({ seed: crypto.getRandomValues(new Uint32Array(1))[0]!, group: 0 });

export const currentPictureSet = (): PictureSet => read() ?? newPictureSet();

export function nextPictureSet(): PictureSet {
  const { seed, group } = currentPictureSet();
  return write({ seed, group: (group + 1) % GROUP_COUNT });
}

export function clearPictureSet(): void {
  memory = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* см. выше */
  }
}
