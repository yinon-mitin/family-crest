import { useEffect, useRef } from 'preact/hooks';
import { SIMPLE_SET } from '../data/simpleSet.ts';
import { symbolInfo } from '../i18n/data.ts';
import { t } from '../i18n/index.ts';
import { findLayer } from '../model/doc.ts';
import type { ShieldLayer } from '../model/types.ts';
import { addSymbol, deleteLayer, updateLayer, useStore } from '../model/store.ts';
import { ColorField, SymbolThumb } from './common.tsx';
import { guardScroll, startPictureDrag } from './dragdrop.ts';
import { layerMeaning, layerTitle } from './names.ts';

/** Простой режим: одна сетка картинок без категорий, поиска и подписей. Нажатие кладёт картинку на щит. */
export function SimplePicker() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? guardScroll(ref.current) : undefined), []);
  return (
    <div class="panel simple-picker" ref={ref}>
      <p class="hint">{t('simple.pickHint')}</p>
      <div class="grid symbols simple" role="group" aria-label={t('simple.pick')}>
        {SIMPLE_SET.map((icon) => (
          // название остаётся только для экранного диктора, на экране — одна картинка
          <button
            key={icon}
            type="button"
            class="sym"
            aria-label={symbolInfo(icon)?.name ?? icon}
            onClick={() => addSymbol(icon)}
            onPointerDown={(e) => startPictureDrag(e, icon, e.currentTarget)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <SymbolThumb icon={icon} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Необязательные цвета: свёрнуты, по умолчанию щит светлый, а символ золотой. */
function Optional({ title, children }: { title: string; children: preact.ComponentChildren }) {
  return (
    <details class="optional">
      <summary>{title}</summary>
      <div class="optional-body">{children}</div>
    </details>
  );
}

function ShieldColor() {
  const doc = useStore((s) => s.doc);
  const shield = doc.layers.find((l): l is ShieldLayer => l.kind === 'shield');
  if (!shield) return null;
  const label = t('simple.shieldColor');
  return (
    <Optional title={label}>
      <ColorField label={label} value={shield.fields[0]?.color ?? null} onChange={(v) => v && updateLayer(shield.id, { fields: shield.fields.map((f, i) => (i === 0 ? { ...f, color: v } : f)) }, 'shieldColor')} />
    </Optional>
  );
}

/** Простой режим: значение символа видно только после выбора его на гербе. */
export function SimpleProps() {
  const doc = useStore((s) => s.doc);
  const id = useStore((s) => s.selected);
  const l = findLayer(doc, id);
  if (!l || l.kind !== 'symbol') {
    return (
      <div class="panel props-panel">
        <p class="hint">{t('simple.hint')}</p>
        <ShieldColor />
      </div>
    );
  }
  const meaning = layerMeaning(l);
  const label = t('simple.symbolColor');
  return (
    <div class="panel props-panel">
      <div class="props-head">
        <h2>{layerTitle(l)}</h2>
        {meaning && <p class="meaning">{t('meaning.prefix', { text: meaning })}</p>}
      </div>
      <p class="hint">{t('simple.moveHint')}</p>
      <Optional title={label}>
        <ColorField label={label} value={l.color} onChange={(v) => v && updateLayer(l.id, { color: v }, 'symbolColor')} />
      </Optional>
      <ShieldColor />
      <button type="button" class="btn danger" onClick={() => deleteLayer(l.id)}>{t('props.delete')}</button>
    </div>
  );
}
