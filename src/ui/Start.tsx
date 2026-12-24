import { useMemo, useState } from 'preact/hooks';
import { HISTORY_SIZE, loadHistory, removeEntry } from '../model/history.ts';
import { emptyDoc, simpleDoc } from '../model/doc.ts';
import { newPictureSet } from '../model/pictures.ts';
import { install, needsIosHint } from '../model/install.ts';
import { openDoc, setState } from '../model/store.ts';
import { TEMPLATES } from '../model/templates.ts';
import { getLang, pick, t } from '../i18n/index.ts';
import { renderCrest } from '../render/renderCrest.ts';
import { About } from './About.tsx';
import { LangSwitch } from './LangSwitch.tsx';
import { pickFile, wipe } from './files.ts';
import { useStore } from '../model/store.ts';

export function Start() {
  const dialog = useStore((s) => s.dialog);
  const installable = useStore((s) => s.installable);
  const [history, setHistory] = useState(loadHistory);
  const saved = history[0];
  const [showTemplates, setShowTemplates] = useState(false);
  // миниатюры шаблонов рисуются только когда список раскрыт
  const cards = useMemo(() => (showTemplates ? TEMPLATES.map((t) => ({ t, svg: renderCrest(t.make(), { prefix: `t-${t.id}-` }) })) : []), [showTemplates]);
  const simpleSvg = useMemo(() => renderCrest(simpleDoc(), { prefix: 'simple-' }), []);
  const savedSvg = useMemo(() => (saved ? renderCrest(saved.doc, { prefix: 'saved-' }) : ''), [saved]);
  const [showHistory, setShowHistory] = useState(false);
  const mine = useMemo(() => (showHistory ? history.map((e) => ({ e, svg: renderCrest(e.doc, { prefix: `h-${e.id}-` }) })) : []), [showHistory, history]);
  const when = new Intl.DateTimeFormat(getLang() === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const remove = (id: string) => {
    if (!window.confirm(t('history.confirm'))) return;
    removeEntry(id);
    setHistory(loadHistory());
  };

  const startSimple = () => {
    newPictureSet(); // новый щит — новый порядок картинок, это важно на общем компьютере
    openDoc(simpleDoc());
  };

  return (
    <div class="start">
      <div class="start-top">
        <LangSwitch class="light" />
      </div>
      <header class="hero">
        <svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><path d="M10 8h44v26c0 12-10 19-22 24C20 53 10 46 10 34z" fill="currentColor" /><path d="M32 14v38M14 28h36" stroke="#e0b44c" stroke-width="4" /></svg>
        <h1>{t('app.title')}</h1>
        <p>{t('start.lead')}</p>
      </header>

      <section aria-labelledby="start-h">
        <h2 id="start-h">{t('start.heading')}</h2>
        <div class="cards">
          {saved && (
            <button type="button" class="card-btn saved" onClick={() => openDoc(saved.doc, saved.id)}>
              <div class="thumb-box" dangerouslySetInnerHTML={{ __html: savedSvg }} />
              <b>{t('start.continue')}</b>
              <span>{t('start.continueNote')}</span>
            </button>
          )}
          <button type="button" class="card-btn main" onClick={startSimple}>
            <div class="thumb-box" dangerouslySetInnerHTML={{ __html: simpleSvg }} />
            <b>{t('start.simple')}</b>
            <span>{t('start.simpleNote')}</span>
          </button>
          <button type="button" class="card-btn blank" onClick={() => openDoc(emptyDoc())}>
            <div class="thumb-box blank-box" aria-hidden="true"><span>+</span></div>
            <b>{t('start.blank')}</b>
            <span>{t('start.blankNote')}</span>
          </button>
        </div>
        {history.length > 0 && (
          <details class="history" open={showHistory} onToggle={(e) => setShowHistory((e.currentTarget as HTMLDetailsElement).open)}>
            <summary>{t('history.title', { n: history.length, max: HISTORY_SIZE })}</summary>
            <p class="hint center">{t('history.note', { max: HISTORY_SIZE })}</p>
            <div class="cards">
              {mine.map(({ e, svg }) => (
                <div key={e.id} class="history-card">
                  <button type="button" class="card-btn" onClick={() => openDoc(e.doc, e.id)}>
                    <div class="thumb-box" dangerouslySetInnerHTML={{ __html: svg }} />
                    <b>{e.doc.family || t(e.doc.simple ? 'start.simple' : 'start.blank')}</b>
                    <span>{e.doc.family ? `${t(e.doc.simple ? 'start.simple' : 'start.blank')} · ` : ''}{when.format(e.updated)}</span>
                  </button>
                  <button type="button" class="mini" aria-label={t('history.remove')} title={t('history.remove')} onClick={() => remove(e.id)}>✕</button>
                </div>
              ))}
            </div>
          </details>
        )}
        <details class="templates" open={showTemplates} onToggle={(e) => setShowTemplates((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>{t('start.templates', { n: TEMPLATES.length })}</summary>
          <div class="cards">
            {cards.map(({ t: tpl, svg }) => (
              <button key={tpl.id} type="button" class="card-btn" onClick={() => openDoc(tpl.make())}>
                <div class="thumb-box" dangerouslySetInnerHTML={{ __html: svg }} />
                <b>{pick(tpl.name)}</b>
                <span>{pick(tpl.description)}</span>
              </button>
            ))}
          </div>
        </details>
      </section>

      {needsIosHint() && <p class="hint center">{t('start.installIos')}</p>}

      <footer class="start-foot">
        {installable && (
          <button type="button" class="btn primary" onClick={() => void install()}>{t('start.install')}</button>
        )}
        <button type="button" class="btn" onClick={pickFile}>{t('start.openFile')}</button>
        <button type="button" class="btn" onClick={() => setState({ dialog: 'about' })}>{t('start.about')}</button>
        <button type="button" class="btn danger" onClick={() => void wipe()}>{t('start.wipe')}</button>
      </footer>
      {dialog === 'about' && <About onClose={() => setState({ dialog: null })} />}
    </div>
  );
}
