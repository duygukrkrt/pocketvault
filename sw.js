/* Saklıca service worker: uygulama kabuğunu önbelleğe alır, çevrimdışı çalışmayı sağlar.
   Kart verisi burada tutulmaz; o localStorage ve IndexedDB'de kalır. */
const CACHE = 'saklica-v3.2.0';
const FONTS = [
  'fonts/bricolage-grotesque-latin-wght-normal.woff2', 'fonts/bricolage-grotesque-latin-ext-wght-normal.woff2',
  'fonts/figtree-latin-wght-normal.woff2', 'fonts/figtree-latin-ext-wght-normal.woff2',
];
const ICONS = ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
const SHELL = ['./', 'index.html', 'style.css', 'theme.js', 'logic.js', 'app.js', 'icon.svg', 'manifest.webmanifest', ...ICONS, ...FONTS];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Önce ağ, olmazsa önbellek: güncelleme varsa kullanıcı hemen görür, çevrimdışıyken de açılır.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Paylaş menüsü ve yer imiyle gelen adresin sorgusunda kullanıcının linki ya da metni vardır.
  // Sayfa sorgusuz istenir: içerik sunucuya gitmez, uzun metin adres sınırına takılmaz.
  const url = new URL(request.url);
  const source = request.mode === 'navigate' && url.search ? url.origin + url.pathname : request;
  event.respondWith(
    fetch(source)
      .then((response) => {
        // Yer imiyle gelen adresler (?url=...) önbelleğe yazılmaz; her biri ayrı bir kayıt olurdu
        if (response.ok && !new URL(request.url).search) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))),
  );
});
