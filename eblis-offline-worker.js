// Somente arquivos públicos desta versão. A fila e os dados privados ficam no IndexedDB.
const root = self.registration.scope;
const prefix = 'antaroth-eblis:' + root;
const cacheName = prefix + ':11';
const paths = [
  '', 'index.html', 'fichas/eblis.html',
  'css/eblis.css', 'css/themes.css', 'css/character-symbol.css', 'css/hub.css',
  'assets/fonts/cormorant-garamond-latin.woff2', 'assets/fonts/OFL-Cormorant-Garamond.txt',
  'assets/art/fibra.webp', 'data/characters.js',
  'js/characters.js', 'js/hub.js', 'js/settings.js', 'js/wheel.js', 'js/wheel-art.js',
  'js/eblis-online.js', 'js/eblis-offline.js', 'js/eblis-page.js', 'js/eblis-export.js',
  'js/eblis-cloud-config.js', 'js/eblis-cloud-api.js', 'js/eblis-sync.js',
  'js/eblis-sync-session.js', 'js/eblis-sync-store.js', 'js/eblis-dom.js', 'js/eblis-import.js',
  'js/eblis-rules.js', 'js/eblis-combat.js', 'js/eblis-liturgy.js', 'js/eblis-records.js',
  'fichas/nyara.html', 'css/nyara.css', 'js/nyara-online.js', 'js/nyara-offline.js',
  'js/nyara-page.js', 'js/nyara-archive.js', 'js/nyara-rules.js', 'js/nyara-cloud-config.js',
  'fichas/lexoh.html', 'css/lexoh.css', 'js/lexoh-page.js', 'js/lexoh-online.js', 'js/lexoh-offline.js',
  'js/lexoh-rules.js', 'js/lexoh-import.js', 'js/lexoh-cloud-config.js',
  'fichas/luccis.html', 'css/luccis.css', 'assets/art/luccis-astrum.webp',
  'js/luccis-page.js', 'js/luccis-online.js', 'js/luccis-offline.js',
  'js/luccis-rules.js', 'js/luccis-abilities.js', 'js/luccis-cloud-config.js',
  'js/sheet-inventory.js',
  'js/character-sheet-online.js', 'js/character-sheet-offline.js',
  'js/eblis-mobile.js', 'js/sheet-local-session.js', 'js/sheets.js', 'js/sheet-format.js', 'js/sheet-autosave.js', 'js/storage.js',
];
const assets = new Set(paths.map(path => new URL(path, root).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...assets].map(url => new Request(url, { cache: 'reload', credentials: 'omit' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix + ':') && key !== cacheName)
      .map(key => caches.delete(key)))),
    self.clients.claim(),
  ]));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  if (request.method !== 'GET' || !assets.has(url.href) || request.headers.has('Authorization')) return;
  event.respondWith(fetch(request).catch(async () => {
    const cached = await (await caches.open(cacheName)).match(url.href);
    return cached ?? Response.error();
  }));
});
