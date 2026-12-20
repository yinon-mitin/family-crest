import { useEffect, useState } from 'preact/hooks';
import { getLang, t } from '../i18n/index.ts';
import { makeShareLink, qrSvg, type ShareLink } from '../model/share.ts';
import { setState, toast, useStore } from '../model/store.ts';
import { Modal } from './Modal.tsx';

export function ShareDialog() {
  const doc = useStore((s) => s.doc);
  const [link, setLink] = useState<ShareLink | null>(null);
  const [failed, setFailed] = useState(false);
  const close = () => setState({ dialog: null });

  useEffect(() => {
    makeShareLink(doc, location, getLang()).then(setLink, () => setFailed(true));
    // ссылка собирается один раз при открытии окна
    // eslint-disable-next-line
  }, []);

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      toast(t('share.copied'));
    } catch {
      toast(t('share.copyFailed'));
    }
  };

  const ok = link && !link.tooLong;
  return (
    <Modal title={t('share.title')} onClose={close}>
      <p class="hint">{t('share.hint')}</p>
      {doc.layers.length === 0 && <p class="warn">{t('export.empty')}</p>}
      {failed && <p class="warn" role="alert">{t('share.failed')}</p>}
      {link?.tooLong && <p class="warn" role="alert">{t('share.tooLong')}</p>}
      {link?.notesDropped && !link.tooLong && <p class="warn">{t('share.notesDropped')}</p>}
      {ok && <div class="qr" role="img" aria-label={t('share.qrLabel')} dangerouslySetInnerHTML={{ __html: qrSvg(link.url) }} />}
      <p class="hint">{t('share.privacy')}</p>
      <div class="row end">
        <button type="button" class="btn" onClick={close}>{t('export.cancel')}</button>
        <button type="button" class="btn primary" disabled={!ok} onClick={copy}>{t('share.copy')}</button>
      </div>
    </Modal>
  );
}
