// Работа без сети. Кешируются только файлы самого сайта: данные участника сюда не попадают.
const CACHE = 'family-crest-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

// новая версия включается, когда закрыты все окна со старой; тогда старый кеш удаляется
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('family-crest-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const cached = (key) => caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true, ignoreVary: true }));
  // страница сначала из сети, чтобы обновления приходили сразу; остальные файлы сначала из кеша
  event.respondWith(
    request.mode === 'navigate'
      ? fetch(request).catch(() => cached('./'))
      : cached(request).then((hit) => hit ?? fetch(request)),
  );
});
