/** Установка сайта как приложения из браузера. */
import { setState } from './store.ts';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

let pending: InstallPrompt | null = null;

/** Браузер сообщает о возможности установки один раз, поэтому слушать нужно с самого начала. */
export function watchInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pending = e as InstallPrompt;
    setState({ installable: true });
  });
  window.addEventListener('appinstalled', () => setState({ installable: false }));
}

export async function install(): Promise<void> {
  const prompt = pending;
  // второй раз тот же запрос браузер не покажет
  pending = null;
  setState({ installable: false });
  await prompt?.prompt();
}

/** На iPhone и iPad кнопки быть не может: установка идёт через меню «Поделиться». */
export function needsIosHint(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios && !(navigator as Navigator & { standalone?: boolean }).standalone;
}
