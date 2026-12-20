import { useEffect } from 'preact/hooks';
import { deleteLayer, duplicateLayer, getState, redo, select, setState, undo, updateLayer, useStore, type Pane } from '../model/store.ts';
import { findLayer } from '../model/doc.ts';
import { t } from '../i18n/index.ts';
import { About } from './About.tsx';
import { AddPanel } from './AddPanel.tsx';
import { Canvas } from './Canvas.tsx';
import { ExportDialog } from './ExportDialog.tsx';
import { ShareDialog } from './ShareDialog.tsx';
import { Header, StageBar } from './Header.tsx';
import { LayersPanel } from './LayersPanel.tsx';
import { PropsPanel } from './PropsPanel.tsx';
import { SimplePicker, SimpleProps } from './SimplePicker.tsx';

const PANES: { id: Pane; label: () => string }[] = [
  { id: 'add', label: () => t('editor.add') },
  { id: 'props', label: () => t('editor.props') },
  { id: 'layers', label: () => t('editor.layers') },
];

const SIMPLE_PANES: { id: Pane; label: () => string }[] = [
  { id: 'add', label: () => t('simple.pane') },
  { id: 'props', label: () => t('editor.props') },
];

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || getState().dialog) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      const st = getState();
      const l = findLayer(st.doc, st.selected);
      if (e.key === 'Escape') select(null);
      if (!l) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteLayer(l.id);
      } else if (mod && key === 'd') {
        e.preventDefault();
        duplicateLayer(l.id);
      } else if (e.key.startsWith('Arrow') && !l.locked && !(l.kind === 'symbol' && l.slot)) {
        e.preventDefault();
        const step = e.shiftKey ? 20 : 4;
        updateLayer(l.id, { x: l.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0), y: l.y + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0) }, 'nudge');
      } else if ((e.key === '+' || e.key === '=' || e.key === '-') && !l.locked) {
        updateLayer(l.id, { scale: Math.max(0.05, l.scale * (e.key === '-' ? 0.95 : 1.05)) }, 'keyscale');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function Editor() {
  const pane = useStore((s) => s.pane);
  const dialog = useStore((s) => s.dialog);
  const toast = useStore((s) => s.toast);
  const simple = useStore((s) => !!s.doc.simple);
  useShortcuts();
  return (
    <div class={simple ? 'editor simple' : 'editor'} data-pane={pane}>
      <Header />
      <main class="workspace">
        <aside class="left">{simple ? <SimplePicker /> : <AddPanel />}</aside>
        <section class="stage" aria-label={t('editor.stage')}>
          <StageBar />
          <div class="canvas-wrap">
            <Canvas />
          </div>
        </section>
        <aside class="right">
          {simple ? (
            <SimpleProps />
          ) : (
            <>
              <PropsPanel />
              <LayersPanel />
            </>
          )}
        </aside>
      </main>
      <nav class="pane-tabs" aria-label={t('editor.panes')}>
        {(simple ? SIMPLE_PANES : PANES).map((p) => (
          <button key={p.id} type="button" class={pane === p.id ? 'on' : ''} aria-pressed={pane === p.id} onClick={() => setState({ pane: p.id })}>
            {p.label()}
          </button>
        ))}
      </nav>
      {dialog === 'about' && <About onClose={() => setState({ dialog: null })} />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'share' && <ShareDialog />}
      {toast && <div class="toast" role="status">{toast}</div>}
    </div>
  );
}
