import { useEffect, useState } from 'preact/hooks';
import type { CrestDoc, Layer, OrnamentId, ShieldLayer, SymbolLayer, TextLayer } from './types.ts';
import { detachSymbol, emptyDoc, findLayer, freeSlot, freshDoc, isFresh, makeOrnament, mottoScale, mottoSpot, offCanvas, makeShield, makeSymbol, makeText, newId, SIMPLE_SYMBOL_SCALE, SYMBOL_BASE, TEXT_SCALE, type Side } from './doc.ts';
import { inside, flatten } from '../render/pathgeom.ts';
import { CANVAS_H, CANVAS_W } from './types.ts';
import { findSame, saveEntry } from './history.ts';
import { ORNAMENTS } from '../render/ornaments.ts';
import { defaultFields, SHAPES } from '../render/shields.ts';
import { t } from '../i18n/index.ts';

export type Pane = 'add' | 'props' | 'layers';
export type TabId = 'shield' | 'work' | 'animal' | 'nature' | 'symbol' | 'ornament' | 'text';

export interface State {
  screen: 'start' | 'editor';
  doc: CrestDoc;
  /** Под каким номером этот герб лежит в истории. */
  entry: string;
  selected: string | null;
  past: CrestDoc[];
  future: CrestDoc[];
  pane: Pane;
  tab: TabId;
  /** Нажатие на символ в каталоге заменяет выбранный символ, а не добавляет новый. */
  replace: boolean;
  toast: string | null;
  /** Браузер готов установить сайт как приложение. */
  installable: boolean;
  dialog: 'about' | 'export' | 'newdoc' | 'share' | null;
}

let state: State = {
  screen: 'start',
  doc: emptyDoc(),
  entry: newId(),
  selected: null,
  past: [],
  future: [],
  pane: 'add',
  tab: 'shield',
  replace: false,
  toast: null,
  dialog: null,
  installable: false,
};

const listeners = new Set<() => void>();
export const getState = (): State => state;

export function setState(patch: Partial<State>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useStore<T>(select: (s: State) => T): T {
  const [value, setValue] = useState(() => select(state));
  useEffect(() => {
    const check = () => setValue(() => select(state));
    listeners.add(check);
    check();
    return () => {
      listeners.delete(check);
    };
  }, []);
  return value;
}

// ---------- история ----------

const HISTORY_LIMIT = 100;
let lastKey = '';
let lastTime = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSave(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 400);
}

/** Записывает отложенные изменения сразу: перед переходом к другому гербу и при закрытии страницы. */
export function flushSave(): void {
  if (saveTimer === undefined) return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  save();
}

function save(): void {
  if (saveEntry(state.entry, state.doc)) toast(t('history.dropped'));
}

/** Изменение документа. Одинаковый `key` в пределах секунды сливается в один шаг отмены. */
export function commit(fn: (doc: CrestDoc) => CrestDoc, key = ''): void {
  const next = fn(state.doc);
  if (next === state.doc) return;
  const now = Date.now();
  const merge = key !== '' && key === lastKey && now - lastTime < 1000;
  lastKey = key;
  lastTime = now;
  setState({
    doc: next,
    past: merge ? state.past : [...state.past, state.doc].slice(-HISTORY_LIMIT),
    future: [],
  });
  scheduleSave();
}

export function undo(): void {
  const prev = state.past[state.past.length - 1];
  if (!prev) return;
  lastKey = '';
  setState({ doc: prev, past: state.past.slice(0, -1), future: [state.doc, ...state.future], selected: keepSelection(prev) });
  scheduleSave();
}

export function redo(): void {
  const next = state.future[0];
  if (!next) return;
  lastKey = '';
  setState({ doc: next, past: [...state.past, state.doc], future: state.future.slice(1), selected: keepSelection(next) });
  scheduleSave();
}

const keepSelection = (doc: CrestDoc): string | null => (findLayer(doc, state.selected) ? state.selected : null);

/**
 * Открывает герб, отмена начинается заново. `entry` задан у герба из истории; новый получает свой номер
 * и попадает в историю после первого изменения, чтобы просмотр шаблонов её не заполнял.
 */
export function openDoc(doc: CrestDoc, entry = newId()): void {
  flushSave();
  lastKey = '';
  setState({ doc, entry, past: [], future: [], selected: null, screen: 'editor', pane: 'add', tab: doc.layers.length ? 'symbol' : 'shield', replace: false, dialog: null });
}

/** Герб из ссылки, QR-кода или файла попадает в историю сразу; такой же не задваивается. */
export function importDoc(doc: CrestDoc): void {
  flushSave();
  const same = findSame(doc);
  openDoc(same?.doc ?? doc, same?.id);
  save();
}

/** «Очистить»: пустой герб того же режима. Это обычный шаг отмены, поэтому без вопроса. */
export function clearCrest(): void {
  if (isFresh(state.doc)) return;
  commit(freshDoc);
  setState({ selected: null, replace: false, pane: 'add', tab: 'shield' });
  toast(t('canvas.cleared'));
}

export function goStart(): void {
  flushSave();
  setState({ screen: 'start', selected: null, dialog: null });
}

// ---------- слои ----------

export const select = (id: string | null): void => setState({ selected: id, replace: id ? state.replace && findLayer(state.doc, id)?.kind === 'symbol' : false });

export function updateLayer(id: string, patch: Partial<Layer>, key = ''): void {
  commit(
    (doc) => ({
      ...doc,
      layers: doc.layers.map((l) => {
        if (l.id !== id) return l;
        let next = { ...l, ...patch } as Layer;
        if (next.kind === 'shield') next = normalizeShield(next);
        return next;
      }),
    }),
    key,
  );
}

function normalizeShield(sh: ShieldLayer): ShieldLayer {
  const want = defaultFields(sh.division, sh.fields).length;
  return sh.fields.length === want ? sh : { ...sh, fields: defaultFields(sh.division, sh.fields) };
}

export function setDoc(patch: Partial<CrestDoc>, key = ''): void {
  commit((doc) => ({ ...doc, ...patch }), key);
}

export function deleteLayer(id: string): void {
  commit((doc) => {
    // символы, привязанные к удаляемому щиту, остаются на месте
    const layers = doc.layers
      .map((l) => (l.kind === 'symbol' && l.slot?.shield === id ? detachSymbol(l, doc) : l))
      .filter((l) => l.id !== id);
    return { ...doc, layers };
  });
  if (state.selected === id) setState({ selected: null, replace: false });
}

/**
 * Элемент перетащили целиком за край холста: он удаляется. `before` — документ и история до начала
 * перетаскивания, чтобы одна «Отмена» вернула его на прежнее место.
 */
export function removeDragged(id: string, before: Pick<State, 'doc' | 'past'>): void {
  const doc = state.doc;
  // щит забирает с собой значки из своих полей, которые тоже оказались за краем
  const gone = new Set(doc.layers.filter((l) => l.id === id || (l.kind === 'symbol' && l.slot?.shield === id && offCanvas(l, doc))).map((l) => l.id));
  const layers = doc.layers.filter((l) => !gone.has(l.id)).map((l) => (l.kind === 'symbol' && l.slot?.shield === id ? detachSymbol(l, doc) : l));
  lastKey = '';
  setState({ doc: { ...doc, layers }, past: [...before.past, before.doc].slice(-HISTORY_LIMIT), future: [], selected: null, replace: false });
  scheduleSave();
  toast(t('canvas.removed'));
}

export function duplicateLayer(id: string): void {
  const l = findLayer(state.doc, id);
  if (!l) return;
  const copy: Layer = { ...l, id: newId(), x: l.x + 30, y: l.y + 30, locked: false };
  if (copy.kind === 'symbol') {
    const free = freeSlot(state.doc);
    if (copy.slot && free) copy.slot = { shield: free.shield.id, field: free.field };
    else if (copy.slot) Object.assign(copy, detachSymbol(copy, state.doc), { id: copy.id, x: copy.x + 30, y: copy.y + 30 });
  }
  commit((doc) => {
    const i = doc.layers.findIndex((x) => x.id === id);
    const layers = [...doc.layers];
    layers.splice(i + 1, 0, copy);
    return { ...doc, layers };
  });
  setState({ selected: copy.id });
}

export function moveLayer(id: string, dir: -1 | 1 | 'top' | 'bottom'): void {
  commit((doc) => {
    const i = doc.layers.findIndex((l) => l.id === id);
    if (i < 0) return doc;
    const j = dir === 'top' ? doc.layers.length - 1 : dir === 'bottom' ? 0 : i + dir;
    if (j < 0 || j >= doc.layers.length || j === i) return doc;
    const layers = [...doc.layers];
    const [l] = layers.splice(i, 1);
    layers.splice(j, 0, l);
    return { ...doc, layers };
  });
}

/** Добавление нового слоя и выбор его на холсте. */
function addLayer(layer: Layer, where: 'top' | 'bottom' = 'top'): void {
  commit((doc) => ({ ...doc, layers: where === 'top' ? [...doc.layers, layer] : [layer, ...doc.layers] }));
  setState({ selected: layer.id });
}

export function addShield(): void {
  const first = !state.doc.layers.some((l) => l.kind === 'shield');
  addLayer(makeShield('heater', 'whole'), 'bottom');
  // у первого щита символы удобнее сразу привязывать к полям
  if (first) setDoc({ snap: true });
}

/** `at` — точка холста, куда символ бросили перетаскиванием (только в простом режиме). */
export function addSymbol(icon: string, at?: [number, number]): void {
  const doc = state.doc;
  if (doc.simple) {
    addLayer(makeSymbol(icon, ...(at ?? simpleSpot(doc)), { scale: SIMPLE_SYMBOL_SCALE }));
    return;
  }
  const free = doc.snap ? freeSlot(doc) : null;
  if (free) {
    addLayer(makeSymbol(icon, 0, 0, { slot: { shield: free.shield.id, field: free.field } }));
    return;
  }
  const n = doc.layers.filter((l) => l.kind === 'symbol').length;
  const dx = ((n % 5) - 2) * 36;
  addLayer(makeSymbol(icon, 500 + dx, 560 + dx * 0.4));
}

/**
 * Простой режим: куда лечь новому символу. Первый встаёт в центр щита, следующие — в ближайшие
 * к центру свободные места, где символ целиком помещается в щит. Если места не осталось,
 * символы ложатся поверх друг друга по спирали: участник всё равно может двигать их сам.
 */
export function simpleSpot(doc: CrestDoc): [number, number] {
  const sh = doc.layers.find((l): l is ShieldLayer => l.kind === 'shield');
  const cx = sh?.x ?? CANVAS_W / 2;
  const cy = (sh?.y ?? CANVAS_H / 2) - 30 * (sh?.scale ?? 1);
  const taken = doc.layers.filter((l): l is SymbolLayer => l.kind === 'symbol');
  if (!sh) return [cx, cy];
  const polys = flatten(SHAPES[sh.shape].d).map((poly) => poly.map(([x, y]): [number, number] => [sh.x + x * sh.scale, sh.y + y * sh.scale]));
  const half = (SYMBOL_BASE * SIMPLE_SYMBOL_SCALE) / 2 + 14;
  const fits = (x: number, y: number) =>
    Array.from({ length: 12 }, (_, k) => [x + half * Math.cos((k * Math.PI) / 6), y + half * Math.sin((k * Math.PI) / 6)] as const).every(([px, py]) => inside(polys, px, py));
  const step = SYMBOL_BASE * SIMPLE_SYMBOL_SCALE * 0.9;
  const spots: [number, number][] = [];
  for (let gy = -6; gy <= 6; gy++) {
    for (let gx = -4; gx <= 4; gx++) {
      // смещение каждого второго ряда даёт плотную укладку
      const x = cx + (gx + (gy % 2 ? 0.5 : 0)) * step;
      const y = cy + gy * step * 0.87;
      if (fits(x, y)) spots.push([Math.round(x), Math.round(y)]);
    }
  }
  spots.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
  const free = spots.find(([x, y]) => taken.every((l) => Math.hypot(l.x - x, l.y - y) > step * 0.8));
  if (free) return free;
  const a = taken.length * 2.4;
  return [Math.round(cx + 120 * Math.cos(a)), Math.round(cy + 120 * Math.sin(a))];
}

export function replaceSymbol(id: string, icon: string): void {
  updateLayer(id, { symbol: icon } as Partial<SymbolLayer>);
}

export function addOrnament(id: OrnamentId): void {
  addLayer(makeOrnament(id), ORNAMENTS[id].behind ? 'bottom' : 'top');
}

export function addText(text = t('text.default')): void {
  addLayer(makeText(text));
}

export function updateText(id: string, patch: Partial<TextLayer>, key = ''): void {
  updateLayer(id, patch, key);
}

/** Простой режим: одна надпись на ленте, `side` — где ей появиться. Пустая строка убирает её. */
export function setMotto(text: string, side: Side = 'bottom'): void {
  const current = state.doc.layers.find((l): l is TextLayer => l.kind === 'text');
  if (!text.trim()) {
    if (!current) return;
    commit((doc) => ({ ...doc, layers: doc.layers.filter((l) => l.id !== current.id) }), 'motto');
    if (state.selected === current.id) setState({ selected: null });
    return;
  }
  const next: TextLayer = current ? { ...current, text } : makeText(text);
  // размер подбирается заново, только если его не меняли вручную
  const auto = !current || current.scale === mottoScale(current);
  next.scale = auto ? mottoScale(next) : Math.min(next.scale, mottoScale({ ...next, scale: TEXT_SCALE }));
  if (!current) Object.assign(next, mottoSpot(state.doc, next, side));
  commit((doc) => ({ ...doc, layers: current ? doc.layers.map((l) => (l.id === current.id ? next : l)) : [...doc.layers, next] }), 'motto');
}

/** Ставит надпись над щитом или под ним; после этого её по-прежнему можно перенести. */
export function placeMotto(id: string, side: Side): void {
  const l = findLayer(state.doc, id);
  if (l?.kind === 'text') updateLayer(id, mottoSpot(state.doc, l, side));
}

export function toast(message: string): void {
  setState({ toast: message });
  setTimeout(() => {
    if (state.toast === message) setState({ toast: null });
  }, 2800);
}
