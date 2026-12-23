// Собирает sw.js: список всех файлов сайта, чтобы после первого открытия он работал без сети.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

export function serviceWorker(): Plugin {
  return {
    name: 'family-crest-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const publicDir = new URL('../public/', import.meta.url);
      const extra = readdirSync(publicDir).sort();
      const built = Object.keys(bundle).filter((f) => f !== 'index.html').sort();
      // версия меняется вместе с любым файлом: имена сборки уже содержат хеш, остальное хешируется по содержимому
      const hash = createHash('sha256').update(built.join('\n'));
      const page = bundle['index.html'];
      if (page?.type === 'asset') hash.update(page.source);
      for (const f of extra) hash.update(f).update(readFileSync(new URL(f, publicDir)));
      const source = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(['./', ...built, ...extra]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
