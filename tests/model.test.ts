import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { loadAll } from './helpers.ts';
import { emptyDoc, isFresh, layerBox, mottoSide, makeOrnament, offCanvas, makeShield, makeSymbol, SIMPLE_FIELD, simpleDoc, TEXT_SCALE } from '../src/model/doc.ts';
import { CANVAS_H, CANVAS_W, type ShieldLayer, type TextLayer } from '../src/model/types.ts';
import { distToEdge, inside, shieldPolys, symbolPolys } from './geom.ts';
import { fromFile, parseDoc, toFile } from '../src/model/serialize.ts';
import { TEMPLATES } from '../src/model/templates.ts';
import { addShield, addSymbol, clearCrest, placeMotto, commit, deleteLayer, duplicateLayer, getState, moveLayer, openDoc, redo, removeDragged, setMotto, undo, updateLayer } from '../src/model/store.ts';

beforeAll(loadAll);

describe('проверка данных', () => {
  test('файл проекта: сохранение и открытие возвращают тот же герб', () => {
    for (const t of TEMPLATES) {
      const doc = t.make();
      const back = fromFile(toFile(doc));
      expect(back).toEqual(doc);
    }
  });

  test('чужие и повреждённые файлы отвергаются', () => {
    expect(fromFile('не json')).toBeNull();
    expect(fromFile('{"app":"other","doc":{}}')).toBeNull();
    expect(fromFile('{"app":"family-crest","doc":{"layers":5}}')).toBeNull();
    expect(parseDoc(null)).toBeNull();
    expect(parseDoc([])).toBeNull();
  });

  test('файлы со старым именем приложения открываются', () => {
    const doc = parseDoc({})!;
    expect(fromFile(JSON.stringify({ app: 'family-tree', doc }))).toEqual(doc);
  });

  test('значения приводятся к допустимым, неизвестное отбрасывается', () => {
    const doc = parseDoc({
      family: 'x'.repeat(500),
      background: 'red',
      layers: [
        { kind: 'symbol', symbol: 'lion', color: 'javascript:alert(1)', halo: '"><script>', x: 1e9, scale: -4, note: 'a'.repeat(5000), id: '"><img src=x>' },
        { kind: 'symbol', symbol: 'нет-такого' },
        { kind: 'unknown' },
        { kind: 'shield', shape: 'cube', division: 'pall', fields: [{ color: 'bad', pattern: 'nope' }] },
        { kind: 'text', text: '<b>x</b>'.repeat(100), font: 'comic', form: 'spiral' },
        'строка',
      ],
    })!;
    expect(doc.family).toHaveLength(80);
    expect(doc.background).toBe('#ffffff');
    expect(doc.layers).toHaveLength(3);
    const [sym, shield, text] = doc.layers;
    if (sym.kind !== 'symbol' || shield.kind !== 'shield' || text.kind !== 'text') throw new Error('порядок слоёв');
    expect(sym.color).toBe('#e0b44c');
    expect(sym.halo).toBe('#1c1c24');
    expect(sym.x).toBeLessThanOrEqual(3000);
    expect(sym.scale).toBeGreaterThan(0);
    expect(sym.note).toHaveLength(1000);
    expect(sym.id).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(shield.shape).toBe('heater');
    expect(shield.fields).toHaveLength(3); // у «вил» три поля
    expect(shield.fields[0].pattern).toBe('stripes');
    expect(text.text).toHaveLength(120);
    expect(text.font).toBe('display');
    expect(text.form).toBe('line');
  });

  test('привязка к несуществующему щиту снимается, символ остаётся', () => {
    const doc = parseDoc({ layers: [{ kind: 'symbol', symbol: 'oak', x: 10, y: 20, slot: { shield: 'ghost', field: 1 } }] })!;
    const s = doc.layers[0];
    expect(s.kind === 'symbol' && s.slot).toBeUndefined();
  });

  test('повторяющиеся идентификаторы переписываются', () => {
    const doc = parseDoc({ layers: [{ kind: 'ornament', ornament: 'laurel', id: 'a' }, { kind: 'ornament', ornament: 'crown', id: 'a' }] })!;
    expect(new Set(doc.layers.map((l) => l.id)).size).toBe(2);
  });
});

describe('редактор: история и слои', () => {
  beforeEach(() => openDoc(emptyDoc()));

  test('отмена и повтор', () => {
    addSymbol('lion');
    addSymbol('oak');
    expect(getState().doc.layers).toHaveLength(2);
    undo();
    expect(getState().doc.layers).toHaveLength(1);
    redo();
    expect(getState().doc.layers).toHaveLength(2);
    undo();
    undo();
    undo(); // лишняя отмена ничего не ломает
    expect(getState().doc.layers).toHaveLength(0);
  });

  test('одинаковый ключ сливается в один шаг отмены', () => {
    addSymbol('lion');
    const id = getState().doc.layers[0].id;
    for (let i = 1; i <= 5; i++) updateLayer(id, { x: i * 10 }, 'drag-test');
    undo();
    expect(getState().doc.layers).toHaveLength(1); // отменилось только перетаскивание целиком
    expect(getState().doc.layers[0].x).not.toBe(50);
  });

  test('новая правка после отмены очищает «повторить»', () => {
    addSymbol('lion');
    undo();
    addSymbol('oak');
    expect(getState().future).toHaveLength(0);
  });

  test('первый щит включает привязку, символы занимают свободные поля по очереди', () => {
    commit((d) => ({ ...d, snap: true, layers: [makeShield('heater', 'pale')] }));
    addSymbol('lion');
    addSymbol('oak');
    addSymbol('house');
    const syms = getState().doc.layers.filter((l) => l.kind === 'symbol');
    expect(syms.map((s) => (s.kind === 'symbol' ? s.slot?.field : -1))).toEqual([0, 1, undefined]);
  });

  test('удаление щита не уничтожает привязанные символы', () => {
    const sh = makeShield('heater', 'whole');
    commit((d) => ({ ...d, snap: true, layers: [sh, makeSymbol('lion', 0, 0, { slot: { shield: sh.id, field: 0 } })] }));
    deleteLayer(sh.id);
    const [l] = getState().doc.layers;
    expect(l.kind === 'symbol' && l.slot).toBeUndefined();
    expect(l.x).toBeCloseTo(500, 0);
  });

  test('копия, порядок слоёв', () => {
    commit((d) => ({ ...d, layers: [makeOrnament('crown'), makeOrnament('stars')] }));
    const [a, b] = getState().doc.layers;
    moveLayer(a.id, 1);
    expect(getState().doc.layers.map((l) => l.id)).toEqual([b.id, a.id]);
    moveLayer(a.id, 1); // уже сверху
    expect(getState().doc.layers[1].id).toBe(a.id);
    duplicateLayer(a.id);
    expect(getState().doc.layers).toHaveLength(3);
    expect(new Set(getState().doc.layers.map((l) => l.id)).size).toBe(3);
  });

  test('смена деления подгоняет число полей щита', () => {
    const sh = makeShield('heater', 'whole');
    commit((d) => ({ ...d, layers: [sh] }));
    updateLayer(sh.id, { division: 'quarterly' });
    const now = getState().doc.layers[0];
    expect(now.kind === 'shield' && now.fields.length).toBe(4);
    updateLayer(sh.id, { division: 'pale' });
    expect((getState().doc.layers[0] as typeof sh).fields.length).toBe(2);
  });
});

describe('простой режим «Пустой щит»', () => {
  beforeEach(() => openDoc(simpleDoc()));

  test('один заблокированный светлый щит без деления и фона', () => {
    const doc = getState().doc;
    expect(doc.simple).toBe(true);
    expect(doc.background).toBeNull();
    expect(doc.layers).toHaveLength(1);
    const [sh] = doc.layers;
    if (sh.kind !== 'shield') throw new Error('ожидался щит');
    expect(sh.division).toBe('whole');
    expect(sh.locked).toBe(true);
    expect(sh.fields).toEqual([{ color: SIMPLE_FIELD, pattern: null, patternColor: '#ffffff' }]);
  });

  test('режим сохраняется в файле и автосохранении', () => {
    const back = fromFile(toFile(getState().doc));
    expect(back).toEqual(getState().doc);
    expect(back!.simple).toBe(true);
    expect(parseDoc({ layers: [], simple: 'да' })!.simple).toBeUndefined();
  });

  test('первый символ встаёт в центр щита, следующие рядом и не друг на друга', () => {
    const sh = getState().doc.layers[0];
    for (const icon of ['lion', 'oak', 'house', 'key', 'sun', 'owl', 'rose', 'anchor']) addSymbol(icon);
    const sz = 200 * 0.85;
    const syms = getState().doc.layers.filter((l) => l.kind === 'symbol');
    expect(syms).toHaveLength(8);
    expect(syms[0].x).toBe(sh.x);
    expect(syms.every((s) => s.kind === 'symbol' && !s.slot)).toBe(true);
    // ни одна пара не лежит почти друг на друге
    for (const a of syms) for (const b of syms) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(sz * 0.7);
  });

  test('первые семь символов целиком внутри щита', () => {
    const sh = getState().doc.layers[0] as ShieldLayer;
    const shield = shieldPolys(sh);
    for (let i = 0; i < 7; i++) addSymbol('lion');
    const doc = getState().doc;
    // зазор до края щита, как у символов в шаблонах: обводка и ореол
    const bad = doc.layers.filter((l) => l.kind === 'symbol' && symbolPolys(l, doc).some((p) => p.some(([x, y]) => !inside(shield, x, y) || distToEdge(shield, x, y) < 12)));
    expect(bad.map((l) => `${l.x},${l.y}`)).toEqual([]);
  });
});

describe('надпись в простом режиме', () => {
  beforeEach(() => openDoc(simpleDoc()));
  const motto = () => getState().doc.layers.find((l): l is TextLayer => l.kind === 'text');

  test('ввод создаёт ленту под щитом, правка меняет её, пустая строка убирает', () => {
    setMotto('Вместе');
    expect(motto()).toMatchObject({ text: 'Вместе', form: 'banner' });
    expect(getState().selected).toBeNull();
    const doc = getState().doc;
    const sh = doc.layers[0]!;
    const shield = layerBox(sh, doc);
    const box = layerBox(motto()!, doc);
    expect(box.cy - box.h / 2).toBeGreaterThanOrEqual(shield.cy + shield.h / 2);
    expect(box.cy + box.h / 2).toBeLessThanOrEqual(CANVAS_H);
    setMotto('Вместе мы');
    expect(getState().doc.layers).toHaveLength(2);
    expect(motto()!.text).toBe('Вместе мы');
    setMotto('  ');
    expect(motto()).toBeUndefined();
  });

  test('длинная надпись помещается на холст, после сокращения снова крупная', () => {
    setMotto('Ш'.repeat(60));
    expect(layerBox(motto()!, getState().doc).w).toBeLessThanOrEqual(CANVAS_W);
    setMotto('Мир');
    expect(motto()!.scale).toBe(TEXT_SCALE);
  });

  test('размер, изменённый вручную, при правке текста сохраняется', () => {
    setMotto('Мир');
    updateLayer(motto()!.id, { scale: 0.4 });
    setMotto('Мир дому');
    expect(motto()!.scale).toBe(0.4);
  });
});

describe('элемент за краем холста', () => {
  const out = (x: number, y: number, over = {}) => offCanvas(makeSymbol('lion', x, y, over), emptyDoc());

  test('считается убранным, только когда ушёл целиком', () => {
    // значок 200×200 с центром в точке (x, y)
    expect(out(-99, 600)).toBe(false);
    expect(out(-101, 600)).toBe(true);
    expect(out(1101, 600)).toBe(true);
    expect(out(500, -101)).toBe(true);
    expect(out(500, 1301)).toBe(true);
    expect(out(500, 1299)).toBe(false);
    // повёрнутый значок шире по диагонали и ещё достаёт до холста
    expect(out(-120, 600, { rotation: 45 })).toBe(false);
  });

  test('удаляется одним шагом отмены, щит уносит с собой значки из своих полей', () => {
    openDoc(TEMPLATES[0]!.make());
    const doc0 = getState().doc;
    const sh = doc0.layers.find((l): l is ShieldLayer => l.kind === 'shield')!;
    updateLayer(sh.id, { x: -2000 });
    removeDragged(sh.id, { doc: doc0, past: [] });
    const left = getState().doc.layers;
    expect(left.some((l) => l.kind === 'shield' || l.kind === 'symbol')).toBe(false);
    expect(left.some((l) => l.kind === 'ornament')).toBe(true);
    undo();
    expect(getState().doc).toEqual(doc0);
  });
});

describe('«Очистить»: начать герб сначала', () => {
  test('в простом режиме остаётся пустой щит, одна «Отмена» возвращает всё', () => {
    openDoc(simpleDoc());
    addSymbol('lion');
    setMotto('Вместе');
    const before = getState().doc;
    clearCrest();
    const { doc, selected } = getState();
    expect(doc.simple).toBe(true);
    expect(doc.layers.map((l) => l.kind)).toEqual(['shield']);
    expect(selected).toBeNull();
    undo();
    expect(getState().doc).toEqual(before);
  });

  test('в полном редакторе убирает слои, фон и название семьи', () => {
    openDoc(TEMPLATES[0]!.make());
    commit((d) => ({ ...d, family: 'Ивановы', background: '#2c5aa0' }));
    clearCrest();
    expect(getState().doc).toEqual(emptyDoc());
    undo();
    expect(getState().doc.family).toBe('Ивановы');
  });

  test('пустой герб не добавляет шаг в историю', () => {
    for (const fresh of [emptyDoc(), simpleDoc()]) {
      openDoc(fresh);
      expect(isFresh(getState().doc)).toBe(true);
      clearCrest();
      expect(getState().past).toHaveLength(0);
    }
  });

  test('сохранённый и открытый заново пустой герб тоже считается пустым', () => {
    for (const fresh of [emptyDoc(), simpleDoc()]) expect(isFresh(fromFile(toFile(fresh))!)).toBe(true);
    openDoc(emptyDoc());
    addShield();
    expect(isFresh(getState().doc)).toBe(false);
  });
});

describe('надпись над щитом или под ним', () => {
  const motto = () => getState().doc.layers.find((l): l is TextLayer => l.kind === 'text')!;
  const shield = () => getState().doc.layers.find((l): l is ShieldLayer => l.kind === 'shield')!;
  /** Просвет между щитом и лентой, в холсте. */
  const gap = () => {
    const doc = getState().doc;
    const s = layerBox(shield(), doc);
    const m = layerBox(motto(), doc);
    return mottoSide(doc, motto()) === 'top' ? s.cy - s.h / 2 - (m.cy + m.h / 2) : m.cy - m.h / 2 - (s.cy + s.h / 2);
  };

  test('по умолчанию под щитом, выбранная сверху встаёт над ним с тем же просветом, и обе в пределах холста', () => {
    openDoc(simpleDoc());
    setMotto('Вместе');
    expect(mottoSide(getState().doc, motto())).toBe('bottom');
    expect(motto().y).toBe(1100);
    const below = gap();
    placeMotto(motto().id, 'top');
    expect(mottoSide(getState().doc, motto())).toBe('top');
    expect(gap()).toBeCloseTo(below, 0);
    const box = layerBox(motto(), getState().doc);
    expect(box.cy - box.h / 2).toBeGreaterThanOrEqual(0);
  });

  test('положение можно выбрать ещё до первой буквы', () => {
    openDoc(simpleDoc());
    setMotto('Мы', 'top');
    expect(mottoSide(getState().doc, motto())).toBe('top');
    expect(gap()).toBeGreaterThan(20);
    setMotto('Мы вместе', 'top');
    expect(gap()).toBeGreaterThan(20);
  });

  test('перенесённую вручную надпись набор текста не возвращает, а выбор положения возвращает', () => {
    openDoc(simpleDoc());
    setMotto('Мы');
    updateLayer(motto().id, { x: 300, y: 500 });
    setMotto('Мы вместе', 'bottom');
    expect([motto().x, motto().y]).toEqual([300, 500]);
    placeMotto(motto().id, 'bottom');
    expect([motto().x, motto().y]).toEqual([500, 1100]);
  });

  test('в полном редакторе надпись идёт за щитом, где бы он ни стоял', () => {
    openDoc(TEMPLATES[0]!.make());
    updateLayer(shield().id, { x: 420, y: 700, scale: 0.6 });
    placeMotto(motto().id, 'top');
    expect(motto().x).toBe(420);
    expect(gap()).toBeGreaterThan(20);
    placeMotto(motto().id, 'bottom');
    expect(gap()).toBeGreaterThan(20);
  });
});

