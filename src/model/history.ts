/**
 * История гербов на этом устройстве: не больше HISTORY_SIZE, сначала изменённые последними.
 * Пустой герб места не занимает. Всё лежит в хранилище браузера и никуда не отправляется.
 */
import { isFresh, sameCrest } from './doc.ts';
import { clearAuto, loadAuto, parseDoc } from './serialize.ts';
import type { CrestDoc } from './types.ts';

export const HISTORY_SIZE = 9;
const KEY = 'family-crest:history:v1';

export interface Entry {
  id: string;
  /** Когда герб меняли в последний раз, мс. */
  updated: number;
  doc: CrestDoc;
}

function write(list: Entry[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    /* хранилище может быть закрыто или переполнено: сайт работает и без него */
    return false;
  }
}

/** Одна запись из хранилища; повреждённая пропускается. */
function entry(v: unknown): Entry[] {
  const e = v as Partial<Record<keyof Entry, unknown>> | null;
  // номер попадает в разметку миниатюры, поэтому только буквы и цифры
  if (!e || typeof e.id !== 'string' || !/^[a-z0-9]+$/.test(e.id)) return [];
  const doc = parseDoc(e.doc);
  return doc ? [{ id: e.id, updated: Number(e.updated) || 0, doc }] : [];
}

export function loadHistory(): Entry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return migrate();
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.flatMap(entry).sort((a, b) => b.updated - a.updated).slice(0, HISTORY_SIZE);
  } catch {
    return [];
  }
}

/** До появления истории на устройстве хранился один герб: он становится первой записью. */
function migrate(): Entry[] {
  const doc = loadAuto();
  if (!doc || isFresh(doc)) return [];
  const list = [{ id: 'first', updated: Date.now(), doc }];
  if (write(list)) clearAuto();
  return list;
}

/** Записывает герб и поднимает его наверх. Отвечает, пришлось ли убрать самый давний. */
export function saveEntry(id: string, doc: CrestDoc): boolean {
  const list = loadHistory();
  const rest = list.filter((e) => e.id !== id);
  if (isFresh(doc)) {
    if (rest.length < list.length) write(rest);
    return false;
  }
  const next = [{ id, updated: Date.now(), doc }, ...rest];
  write(next.slice(0, HISTORY_SIZE));
  return next.length > HISTORY_SIZE;
}

export function removeEntry(id: string): void {
  write(loadHistory().filter((e) => e.id !== id));
}

/** Запись с таким же гербом, если она уже есть. */
export const findSame = (doc: CrestDoc): Entry | undefined => loadHistory().find((e) => sameCrest(e.doc, doc));

export function clearHistory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* см. выше */
  }
  clearAuto();
}
