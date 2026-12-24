import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { symbolInfo } from '../i18n/data.ts';
import { t } from '../i18n/index.ts';
import { findLayer, mottoSide, type Side } from '../model/doc.ts';
import { currentPictureSet, GROUP_COUNT, nextPictureSet, pictureGroups } from '../model/pictures.ts';
import type { ShieldLayer, TextLayer } from '../model/types.ts';
import { textBox } from '../render/text.ts';
import { addSymbol, deleteLayer, placeMotto, setMotto, updateLayer, useStore } from '../model/store.ts';
import { ColorField, MottoSide, SymbolThumb } from './common.tsx';
import { guardScroll, startPictureDrag } from './dragdrop.ts';
import { layerTitle } from './names.ts';

/**
 * Простой режим: одна сетка картинок без категорий, поиска и подписей. Нажатие кладёт картинку на щит.
 * Показана одна из нескольких групп, «Обновить список» листает их по кругу.
 */
export function SimplePicker() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? guardScroll(ref.current) : undefined), []);
  const [set, setSet] = useState(currentPictureSet);
  const groups = useMemo(() => pictureGroups(set.seed), [set.seed]);
  const refresh = () => {
    setSet(nextPictureSet());
    ref.current?.parentElement?.scrollTo({ top: 0 });
  };
  return (
    <div class="panel simple-picker" ref={ref}>
      <p class="hint">{t('simple.pickHint')}</p>
      <div class="refresh">
        <button type="button" class="btn" onClick={refresh}>
          <span aria-hidden="true">↻ </span>
          {t('simple.refresh')}
        </button>
        <span class="hint">{t('simple.group', { n: set.group + 1, total: GROUP_COUNT })}</span>
      </div>
      <div class="grid symbols simple" role="group" aria-label={t('simple.pick')}>
        {groups[set.group]!.map((icon) => (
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
function Optional({ title, open, children }: { title: string; open?: boolean; children: preact.ComponentChildren }) {
  return (
    <details class="optional" open={open}>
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

/** Необязательная надпись на ленте под щитом. */
function Motto({ open }: { open: boolean }) {
  const doc = useStore((s) => s.doc);
  const motto = doc.layers.find((l): l is TextLayer => l.kind === 'text');
  const missing = motto ? textBox(motto).missing : [];
  const label = t('simple.motto');
  // положение можно выбрать и до того, как надпись набрана
  const [chosen, setChosen] = useState<Side>('bottom');
  const side = motto ? mottoSide(doc, motto) : chosen;
  const pick = (next: Side) => {
    setChosen(next);
    if (motto) placeMotto(motto.id, next);
  };
  return (
    <Optional title={label} open={open || undefined}>
      <input type="text" aria-label={label} maxLength={60} placeholder={t('text.placeholder')} value={motto?.text ?? ''} onInput={(e) => setMotto((e.target as HTMLInputElement).value, side)} />
      <MottoSide value={side} onPick={pick} />
      {missing.length > 0 && <p class="warn">{t('label.missing', { chars: missing.join(' ') })}</p>}
    </Optional>
  );
}

/** Простой режим: без толкований символов — только интуитивный выбор. */
export function SimpleProps() {
  const doc = useStore((s) => s.doc);
  const id = useStore((s) => s.selected);
  const l = findLayer(doc, id);
  const symbol = l?.kind === 'symbol' ? l : null;
  const text = l?.kind === 'text' ? l : null;
  const chosen = symbol ?? text;
  const label = t('simple.symbolColor');
  // блоки не переставляются, поэтому поле надписи не теряет фокус, когда меняется выбранный слой
  return (
    <div class="panel props-panel">
      {chosen && (
        <div class="props-head">
          <h2>{layerTitle(chosen)}</h2>
        </div>
      )}
      <p class="hint">{t(chosen ? 'simple.moveHint' : 'simple.hint')}</p>
      {symbol && (
        <Optional title={label}>
          <ColorField label={label} value={symbol.color} onChange={(v) => v && updateLayer(symbol.id, { color: v }, 'symbolColor')} />
        </Optional>
      )}
      <ShieldColor />
      <Motto open={!!text} />
      {chosen && (
        <button type="button" class="btn danger" onClick={() => deleteLayer(chosen.id)}>{t('props.delete')}</button>
      )}
    </div>
  );
}
