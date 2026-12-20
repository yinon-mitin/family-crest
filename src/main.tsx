import { render } from 'preact';
import '@fontsource/cormorant/cyrillic-700.css';
import '@fontsource/cormorant/latin-700.css';
import './ui/styles.css';
import { loadSymbols } from './data/symbols.ts';
import { applyDocumentLang, t } from './i18n/index.ts';
import { loadFontsBrowser } from './render/fonts.ts';
import { decodeDoc, payloadFromHash } from './model/share.ts';
import { loadAuto } from './model/serialize.ts';
import { openDoc, toast } from './model/store.ts';
import { App } from './ui/App.tsx';

/** Открыта ссылка из QR-кода: герб лежит во фрагменте адреса. */
async function openShared(): Promise<void> {
  const payload = payloadFromHash(location.hash);
  if (!payload) return;
  history.replaceState(null, '', location.pathname + location.search);
  const doc = await decodeDoc(payload);
  if (!doc || doc.layers.length === 0) {
    toast(t('share.broken'));
    return;
  }
  const mine = loadAuto();
  if (mine && mine.layers.length > 0 && !window.confirm(t('share.replaceConfirm'))) return;
  openDoc(doc);
  toast(t('share.opened'));
}

async function main() {
  const root = document.getElementById('app')!;
  applyDocumentLang();
  root.textContent = t('app.loading');
  try {
    await Promise.all([loadFontsBrowser(), loadSymbols()]);
  } catch (e) {
    root.textContent = t('app.loadFailed');
    console.error(e);
    return;
  }
  root.textContent = '';
  render(<App />, root);
  await openShared();
}

void main();
