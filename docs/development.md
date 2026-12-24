# Development

[Back to the project page](../README.md) · [Русская версия](../README.ru.md)

A static site: Vite, TypeScript and Preact, published on GitHub Pages. No server and no database.

## Running locally

Requires Node.js 22.18 or newer.

```bash
npm install
npm run dev        # http://localhost:5173/family-crest/
npm test           # unit tests (Vitest)
npm run e2e        # browser tests (Playwright); they build the site themselves
npm run build      # type check and build into dist/
```

Browser tests need `npx playwright install chromium` and the `pdfinfo` and `pdftoppm` tools from poppler. WebKit is enabled with `E2E_WEBKIT=1`.

## How it works

A crest is a document made of layers (`src/model/types.ts`). One function, `renderCrest` (`src/render/renderCrest.ts`), turns it into SVG for the editor and for every export, so a downloaded file matches the screen. The SVG holds only paths, solid fills and `clipPath`: no `<text>`, filters, masks or `<pattern>`, which differ between browsers and PDF. Text is converted to outlines, so it cannot be selected in the PDF.

```
src/model/    document, history, templates, data validation, sharing, installation
src/render/   shields and divisions, patterns, ornaments, text, symbol fitting
src/export/   SVG, PNG and PDF
src/ui/       screens and panels
src/data/     symbol catalog, colors, reflection questions
src/i18n/     interface strings and English data
scripts/      icon selection and the offline service worker
```

- **Symbols on a shield** are fitted to their field (`fitField` in `src/render/shields.ts`).
- **Simple mode pictures** are the whole catalog, shuffled per shield and split into 4 groups with every theme in each (`src/model/pictures.ts`).
- **History:** up to 9 crests in `localStorage` (`src/model/history.ts`). A new crest is stored after its first change, so browsing templates does not fill the list; a crest opened from a link or a file is stored at once, and an identical one is not duplicated.
- **Share / QR code:** the crest is compressed into the link after `#`, which the browser never sends to a server (`src/model/share.ts`).
- **Offline and installation:** `public/manifest.webmanifest`, plus a service worker generated at build time from `scripts/sw.template.js`. It caches only the site's own files. A new version takes over once all open windows of the old one are closed; the page itself is always requested from the network first. It is not registered in `npm run dev`.
- **Themes:** CSS variables at the top of `src/ui/styles.css`, switched by `prefers-color-scheme`. The sheet under the crest stays light in both, so the crest looks like the exported file.

## Editing the content

Russian is the source language; English sits next to it.

| File | Content |
| --- | --- |
| `src/data/catalog.ts` | symbols, names and meanings (icons are game-icons.net ids) |
| `src/data/ownIcons.ts` | icons drawn for the site: one path in a 512×512 box |
| `src/data/tinctures.ts` | colors and their meanings |
| `src/data/prompts.ts` | reflection questions |
| `src/model/templates.ts` | templates, in both languages |
| `src/i18n/ru.ts`, `en.ts` | interface strings, same keys in both |
| `src/i18n/dataEn.ts` | English symbols, colors, shapes and questions |
| `src/ui/About.tsx` | the About page and the facilitator guide |

To add a language: add it to `Lang` and `LANGS` in `src/i18n/index.ts` and to `src/ui/LangSwitch.tsx`, create a dictionary with the keys of `ru.ts`, translate the data (as in `dataEn.ts`), templates and About.

## Tests

- `tests/`: the document model, rendering, template geometry in both languages (nothing overlaps or leaves the canvas), translations, sharing, picture groups.
- `e2e/`: making and exporting a crest on desktop and phone, touch dragging, sharing, no external requests, text contrast in both themes, installation and work without a network.

## Deployment

Every push to `main` runs type checks and all tests in GitHub Actions, then publishes to GitHub Pages (`.github/workflows/deploy.yml`). The site path is set in `vite.config.ts` (`base: '/family-crest/'`).
