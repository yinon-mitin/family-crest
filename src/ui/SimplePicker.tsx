import { SIMPLE_SET } from '../data/simpleSet.ts';
import { symbolInfo } from '../i18n/data.ts';
import { t } from '../i18n/index.ts';
import { findLayer } from '../model/doc.ts';
import { addSymbol, deleteLayer, useStore } from '../model/store.ts';
import { SymbolThumb } from './common.tsx';
import { layerMeaning, layerTitle } from './names.ts';

/** Простой режим: одна сетка картинок без категорий, поиска и подписей. Нажатие кладёт картинку на щит. */
export function SimplePicker() {
  return (
    <div class="panel simple-picker">
      <p class="hint">{t('simple.pickHint')}</p>
      <div class="grid symbols simple" role="group" aria-label={t('simple.pick')}>
        {SIMPLE_SET.map((icon) => (
          // название остаётся только для экранного диктора, на экране — одна картинка
          <button key={icon} type="button" class="sym" aria-label={symbolInfo(icon)?.name ?? icon} onClick={() => addSymbol(icon)}>
            <SymbolThumb icon={icon} />
          </button>
        ))}
      </div>
    </div>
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
      </div>
    );
  }
  const meaning = layerMeaning(l);
  return (
    <div class="panel props-panel">
      <div class="props-head">
        <h2>{layerTitle(l)}</h2>
        {meaning && <p class="meaning">{t('meaning.prefix', { text: meaning })}</p>}
      </div>
      <p class="hint">{t('simple.moveHint')}</p>
      <button type="button" class="btn danger" onClick={() => deleteLayer(l.id)}>{t('props.delete')}</button>
    </div>
  );
}
