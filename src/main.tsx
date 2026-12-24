import { render } from 'preact';
import '@fontsource/cormorant/cyrillic-700.css';
import '@fontsource/cormorant/latin-700.css';
import './ui/styles.css';
import { loadSymbols } from './data/symbols.ts';
import { applyDocumentLang, t } from './i18n/index.ts';
import { loadFontsBrowser } from './render/fonts.ts';
import { watchInstall } from './model/install.ts';
import { decodeDoc, payloadFromHash } from './model/share.ts';
import { flushSave, importDoc, toast } from './model/store.ts';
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
  toast(t('share.opened'));
  importDoc(doc);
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
  // ссылку вставили в адресную строку уже открытой вкладки: страница не перезагружается
  window.addEventListener('hashchange', () => void openShared());
}

window.addEventListener('pagehide', flushSave);

watchInstall();
// работа без сети: только в собранном сайте, при разработке кеш мешал бы
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);

void main();
