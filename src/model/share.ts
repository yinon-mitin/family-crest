import qrcode from 'qrcode-generator';
import type { CrestDoc } from './types.ts';
import { parseDoc } from './serialize.ts';

/**
 * Передача герба через ссылку: документ сжимается и кладётся во фрагмент адреса (#c=…).
 * Фрагмент не уходит на сервер, поэтому никакой базы данных не нужно: QR-код просто ведёт на сайт с данными внутри.
 */

const PARAM = 'c';
/** Предел байтов в QR-коде версии 40 с низкой коррекцией ошибок. */
const QR_MAX_BYTES = 2900;

/** Ключи, по которым строится слой по умолчанию: их нельзя опускать. */
const KEEP = new Set(['id', 'kind', 'symbol', 'division']);

const round = (n: number): number => Math.round(n * 100) / 100;

/** Убирает всё, что совпадает со значениями по умолчанию: parseDoc вернёт их при чтении. */
function compact(doc: CrestDoc, keepNotes: boolean): unknown {
  const ids = new Map(doc.layers.map((l, i) => [l.id, i.toString(36)]));
  const layers = doc.layers.map((l) => {
    const seed = l.kind === 'symbol' ? { kind: l.kind, symbol: l.symbol } : { kind: l.kind, ...(l.kind === 'shield' ? { division: l.division } : {}) };
    const def = parseDoc({ layers: [seed] })?.layers[0] as unknown as Record<string, unknown> | undefined;
    const out: Record<string, unknown> = {};
    for (const [k, v0] of Object.entries(l)) {
      if (k === 'note' && !keepNotes) continue;
      let v: unknown = v0;
      if (k === 'id') v = ids.get(l.id);
      else if (k === 'slot' && l.kind === 'symbol' && l.slot) v = { shield: ids.get(l.slot.shield) ?? '', field: l.slot.field };
      else if (typeof v0 === 'number') v = round(v0);
      if (!KEEP.has(k) && JSON.stringify(def?.[k]) === JSON.stringify(v)) continue;
      out[k] = v;
    }
    return out;
  });
  return {
    ...(doc.family ? { family: doc.family } : {}),
    ...(doc.background ? { background: doc.background } : {}),
    ...(doc.snap ? { snap: true } : {}),
    ...(doc.simple ? { simple: true } : {}),
    layers,
  };
}

const toB64 = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64 = (text: string): Uint8Array => {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeDoc(doc: CrestDoc, keepNotes = true): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(compact(doc, keepNotes)));
  return toB64(await pipe(json, new CompressionStream('deflate-raw')));
}

export async function decodeDoc(payload: string): Promise<CrestDoc | null> {
  try {
    const json = await pipe(fromB64(payload), new DecompressionStream('deflate-raw'));
    if (json.length > 2_000_000) return null;
    return parseDoc(JSON.parse(new TextDecoder().decode(json)));
  } catch {
    return null;
  }
}

export interface ShareLink {
  url: string;
  /** Заметки не поместились в QR-код и в ссылку не вошли. */
  notesDropped: boolean;
  /** Даже без заметок ссылка слишком длинная для QR-кода. */
  tooLong: boolean;
}

export async function makeShareLink(doc: CrestDoc, base: { origin: string; pathname: string }, lang: string): Promise<ShareLink> {
  const build = async (notes: boolean) => `${base.origin}${base.pathname}?lang=${lang}#${PARAM}=${await encodeDoc(doc, notes)}`;
  let url = await build(true);
  let notesDropped = false;
  if (url.length > QR_MAX_BYTES && doc.layers.some((l) => l.note)) {
    url = await build(false);
    notesDropped = true;
  }
  return { url, notesDropped, tooLong: url.length > QR_MAX_BYTES };
}

/** Данные из адреса страницы, если её открыли по QR-коду. */
export function payloadFromHash(hash: string): string | null {
  const m = new RegExp(`^#${PARAM}=([A-Za-z0-9_-]+)$`).exec(hash);
  return m ? m[1]! : null;
}

/** QR-код в виде SVG: один путь, тихая зона четыре модуля. */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'L');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const q = 4;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  }
  const size = n + q * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
