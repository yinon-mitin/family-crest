import { CANVAS_H, CANVAS_W } from '../model/types.ts';
import { addSymbol } from '../model/store.ts';

// Перетаскивание картинки из сетки на холст. Работает мышью и пальцем.
// Мышь: картинка «берётся», как только указатель сдвинулся на несколько пикселей.
// Палец: нужно коротко задержать его на картинке, иначе жест остаётся прокруткой сетки.
// Обычный клик по картинке по-прежнему кладёт её в свободное место щита.

const MOVE_PX = 8;
const HOLD_MS = 220;
const GHOST_SIZE = 84;
/** Палец закрывает картинку, поэтому «призрак» держим выше пальца. */
const TOUCH_LIFT = 64;

let active = false;

/**
 * Браузер решает, прокручивать ли страницу, по обработчикам touchmove, которые уже стояли в начале жеста,
 * поэтому защиту от прокрутки нужно повесить на сетку заранее, а не при начале перетаскивания.
 */
export function guardScroll(el: HTMLElement): () => void {
  const block = (ev: TouchEvent) => {
    if (active) ev.preventDefault();
  };
  el.addEventListener('touchmove', block, { passive: false });
  return () => el.removeEventListener('touchmove', block);
}

export function startPictureDrag(e: PointerEvent, icon: string, source: HTMLElement): void {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const touch = e.pointerType !== 'mouse';
  const id = e.pointerId;
  const sx = e.clientX;
  const sy = e.clientY;
  let x = sx;
  let y = sy;
  let dragging = false;
  let ghost: HTMLElement | null = null;
  let frame = 0;
  let timer = 0;
  const lift = touch ? TOUCH_LIFT : 0;

  const canvas = (): SVGSVGElement | null => document.querySelector('svg.canvas');
  const over = (): boolean => {
    const r = canvas()?.getBoundingClientRect();
    return !!r && x >= r.left && x <= r.right && y - lift >= r.top && y - lift <= r.bottom;
  };

  const paint = () => {
    frame = 0;
    if (!ghost) return;
    ghost.style.transform = `translate3d(${x - GHOST_SIZE / 2}px, ${y - lift - GHOST_SIZE / 2}px, 0)`;
    ghost.classList.toggle('over', over());
  };

  const begin = () => {
    dragging = true;
    active = true;
    const art = source.querySelector('svg');
    ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    if (art) ghost.appendChild(art.cloneNode(true));
    document.body.appendChild(ghost);
    document.body.classList.add('dragging-pic');
    navigator.vibrate?.(8);
    paint();
  };

  const cleanup = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    ghost?.remove();
    document.body.classList.remove('dragging-pic');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey);
    active = false;
  };

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    x = ev.clientX;
    y = ev.clientY;
    if (!dragging) {
      if (Math.hypot(x - sx, y - sy) < MOVE_PX) return;
      // палец сдвинулся раньше времени: это прокрутка, не перетаскивание
      if (touch) return cleanup();
      begin();
    }
    ev.preventDefault();
    if (!frame) frame = requestAnimationFrame(paint);
  };

  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    const wasDragging = dragging;
    const hit = wasDragging && over();
    const at = hit ? toCanvas(x, y - lift) : null;
    cleanup();
    if (!wasDragging) return; // обычное нажатие: дальше сработает click
    // после перетаскивания браузер всё равно шлёт click по картинке, второй раз её класть не нужно
    const swallow = (c: Event) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, true), 60);
    if (at) addSymbol(icon, at);
  };

  const onCancel = (ev: PointerEvent) => {
    if (ev.pointerId === id) cleanup();
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') cleanup();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey);
  if (touch) timer = window.setTimeout(begin, HOLD_MS);
}

/** Точка экрана в координатах холста, не ближе к краю, чем полразмера картинки. */
function toCanvas(cx: number, cy: number): [number, number] | null {
  const svg = document.querySelector<SVGSVGElement>('svg.canvas');
  const m = svg?.getScreenCTM();
  if (!svg || !m) return null;
  const pt = svg.createSVGPoint();
  pt.x = cx;
  pt.y = cy;
  const p = pt.matrixTransform(m.inverse());
  const pad = 60;
  return [Math.round(Math.min(CANVAS_W - pad, Math.max(pad, p.x))), Math.round(Math.min(CANVAS_H - pad, Math.max(pad, p.y)))];
}
