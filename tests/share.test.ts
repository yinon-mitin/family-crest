import { beforeAll, describe, expect, test } from 'vitest';
import { loadAll } from './helpers.ts';
import { simpleDoc, makeSymbol } from '../src/model/doc.ts';
import { CATALOG } from '../src/data/catalog.ts';
import { TEMPLATES } from '../src/model/templates.ts';
import { decodeDoc, encodeDoc, makeShareLink, payloadFromHash, qrSvg } from '../src/model/share.ts';
import { parseDoc } from '../src/model/serialize.ts';
import type { CrestDoc } from '../src/model/types.ts';

beforeAll(loadAll);

// id слоёв при передаче заменяются, поэтому сравниваем документы без них
const strip = (d: CrestDoc) => JSON.stringify(d, (k, v) => (k === 'id' || k === 'shield' ? undefined : v));

describe('передача герба по ссылке', () => {
  test('простой герб проходит туда и обратно без потерь', async () => {
    const doc = simpleDoc();
    doc.layers.push(makeSymbol(CATALOG[0]!.icon, 300, 400), makeSymbol(CATALOG[3]!.icon, 300, 400));
    const back = (await decodeDoc(await encodeDoc(doc)))!;
    expect(strip(back)).toBe(strip(parseDoc(doc)!));
    expect(back.simple).toBe(true);
  });

  test('каждый шаблон проходит туда и обратно', async () => {
    for (const tpl of TEMPLATES) {
      const doc = tpl.make();
      const back = (await decodeDoc(await encodeDoc(doc)))!;
      expect(strip(back), tpl.id).toBe(strip(parseDoc(doc)!));
      // привязка символов к полям щита сохраняется
      const shield = back.layers.find((l) => l.kind === 'shield')?.id;
      for (const l of back.layers) if (l.kind === 'symbol' && l.slot) expect(l.slot.shield).toBe(shield);
    }
  });

  test('ссылка каждого шаблона помещается в QR-код', async () => {
    for (const tpl of TEMPLATES) {
      const link = await makeShareLink(tpl.make(), { origin: 'https://x.github.io', pathname: '/family-crest/' }, 'ru');
      expect(link.tooLong, tpl.id).toBe(false);
      expect(qrSvg(link.url)).toContain('<path');
    }
  });

  test('слишком длинные заметки отбрасываются, а герб остаётся', async () => {
    const doc = simpleDoc();
    for (let i = 0; i < 6; i++) doc.layers.push({ ...makeSymbol(CATALOG[i]!.icon, 300, 400), note: Array.from({ length: 1000 }, () => String.fromCharCode(0x410 + Math.floor(Math.random() * 60))).join('') });
    const link = await makeShareLink(doc, { origin: 'https://x.github.io', pathname: '/family-crest/' }, 'ru');
    expect(link.notesDropped).toBe(true);
    expect(link.tooLong).toBe(false);
  });

  test('повреждённые данные не открываются и не ломают сайт', async () => {
    expect(await decodeDoc('!!!')).toBeNull();
    expect(await decodeDoc('AAAA')).toBeNull();
  });

  test('данные берутся только из правильного фрагмента адреса', () => {
    expect(payloadFromHash('#c=abc_-1')).toBe('abc_-1');
    expect(payloadFromHash('')).toBeNull();
    expect(payloadFromHash('#c=<script>')).toBeNull();
    expect(payloadFromHash('#x=abc')).toBeNull();
  });
});
