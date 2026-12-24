import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { loadAll } from './helpers.ts';
import { emptyDoc, simpleDoc } from '../src/model/doc.ts';
import { clearHistory, HISTORY_SIZE, loadHistory, removeEntry, saveEntry } from '../src/model/history.ts';
import { decodeDoc, encodeDoc } from '../src/model/share.ts';
import { addSymbol, clearCrest, flushSave, getState, goStart, importDoc, openDoc } from '../src/model/store.ts';
import { TEMPLATES } from '../src/model/templates.ts';
import type { CrestDoc } from '../src/model/types.ts';

const data = new Map<string, string>();
beforeAll(loadAll);
beforeEach(() => {
  data.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.useFakeTimers();
});
afterEach(() => {
  flushSave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const named = (family: string): CrestDoc => ({ ...emptyDoc(), family });
const families = () => loadHistory().map((e) => e.doc.family);

describe('история гербов', () => {
  test(`хранится не больше ${HISTORY_SIZE}: самый давний уступает место`, () => {
    expect(HISTORY_SIZE).toBe(9);
    for (let i = 1; i <= 9; i++) {
      vi.advanceTimersByTime(1000);
      expect(saveEntry(`e${i}`, named(`${i}`))).toBe(false);
    }
    vi.advanceTimersByTime(1000);
    expect(saveEntry('e10', named('10'))).toBe(true);
    expect(families()).toEqual(['10', '9', '8', '7', '6', '5', '4', '3', '2']);
  });

  test('изменённый герб поднимается наверх и не задваивается', () => {
    saveEntry('a', named('A'));
    vi.advanceTimersByTime(1000);
    saveEntry('b', named('B'));
    vi.advanceTimersByTime(1000);
    saveEntry('a', named('A2'));
    expect(families()).toEqual(['A2', 'B']);
  });

  test('пустой герб не занимает место, очищенный уходит из истории', () => {
    saveEntry('a', emptyDoc());
    saveEntry('b', simpleDoc());
    expect(loadHistory()).toEqual([]);
    saveEntry('c', named('C'));
    saveEntry('c', emptyDoc());
    expect(loadHistory()).toEqual([]);
  });

  test('герб можно удалить, а «стереть всё» убирает всю историю', () => {
    saveEntry('a', named('A'));
    saveEntry('b', named('B'));
    removeEntry('a');
    expect(families()).toEqual(['B']);
    clearHistory();
    expect(loadHistory()).toEqual([]);
    expect(data.size).toBe(0);
  });

  test('герб, сохранённый до появления истории, становится её первой записью', () => {
    data.set('family-crest:autosave:v1', JSON.stringify(named('Старый')));
    expect(families()).toEqual(['Старый']);
    expect(data.has('family-crest:autosave:v1')).toBe(false);
    expect(families()).toEqual(['Старый']);
  });

  test('повреждённые записи пропускаются', () => {
    data.set('family-crest:history:v1', JSON.stringify([{ id: '"><img>', doc: named('X') }, { id: 'ok', updated: 1, doc: named('Y') }, { id: 'bad' }, null]));
    expect(families()).toEqual(['Y']);
    data.set('family-crest:history:v1', 'не json');
    expect(loadHistory()).toEqual([]);
  });
});

describe('что попадает в историю из редактора', () => {
  test('шаблон, открытый и не изменённый, в историю не попадает', () => {
    openDoc(TEMPLATES[0]!.make());
    vi.advanceTimersByTime(1000);
    goStart();
    expect(loadHistory()).toEqual([]);
  });

  test('два пустых щита подряд дают две записи, переход не теряет отложенную запись', () => {
    openDoc(simpleDoc());
    addSymbol('lion');
    openDoc(simpleDoc()); // раньше, чем прошла задержка записи
    addSymbol('oak');
    goStart();
    expect(loadHistory()).toHaveLength(2);
  });

  test('открытый из истории герб изменяется на месте', () => {
    openDoc(simpleDoc());
    addSymbol('lion');
    goStart();
    const [first] = loadHistory();
    openDoc(first!.doc, first!.id);
    addSymbol('oak');
    vi.advanceTimersByTime(1000);
    expect(loadHistory()).toHaveLength(1);
    expect(loadHistory()[0]!.doc.layers).toHaveLength(3);
  });

  test('«Очистить» убирает герб из истории, соседние остаются', () => {
    openDoc(simpleDoc());
    addSymbol('lion');
    openDoc(simpleDoc());
    addSymbol('oak');
    clearCrest();
    vi.advanceTimersByTime(1000);
    expect(loadHistory()).toHaveLength(1);
  });

  test('герб из ссылки сразу добавляется в историю, повторное открытие той же ссылки не задваивает', async () => {
    vi.useRealTimers(); // сжатие ссылки работает с настоящими таймерами
    openDoc(simpleDoc());
    addSymbol('lion');
    const sent = TEMPLATES.find((t) => t.id === 'quarters')!.make(); // со значками, привязанными к щиту
    const payload = await encodeDoc(sent);
    importDoc((await decodeDoc(payload))!);
    expect(loadHistory()).toHaveLength(2);
    expect(getState().screen).toBe('editor');
    importDoc((await decodeDoc(payload))!);
    expect(loadHistory()).toHaveLength(2);
    expect(getState().entry).toBe(loadHistory()[0]!.id);
  });
});
