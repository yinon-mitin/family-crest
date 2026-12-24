import { download, fileName } from '../export/download.ts';
import { fromFile, toFile } from '../model/serialize.ts';
import { clearHistory } from '../model/history.ts';
import { emptyDoc } from '../model/doc.ts';
import { clearPictureSet } from '../model/pictures.ts';
import { t } from '../i18n/index.ts';
import { flushSave, getState, importDoc, openDoc, toast } from '../model/store.ts';

export function saveFile(): void {
  const { doc } = getState();
  download(new Blob([toFile(doc)], { type: 'application/json' }), fileName(doc, 'json', t('file.projectSuffix')));
  toast(t('file.saved'));
}

export async function openFile(file: File): Promise<void> {
  if (file.size > 5_000_000) {
    toast(t('file.tooLarge'));
    return;
  }
  const doc = fromFile(await file.text());
  if (!doc) {
    toast(t('file.notProject'));
    return;
  }
  importDoc(doc);
}

export function pickFile(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = () => input.files?.[0] && void openFile(input.files[0]);
  input.click();
}

/** Полностью стирает данные участника с этого устройства. */
export function wipe(): boolean {
  if (!window.confirm(t('file.wipeConfirm'))) return false;
  flushSave(); // отложенная запись не должна вернуть стёртое
  clearHistory();
  clearPictureSet();
  openDoc(emptyDoc());
  return true;
}
