const CACHE = 'atrament-shell-v35';
const ASSETS = ['/', '/index.html', '/static/style.css', '/static/app.js', '/static/operation-progress.js', '/static/model.js', '/static/editor.js', '/static/manuscript.js', '/static/writing-stats.js', '/static/storage.js', '/static/archive.js', '/static/i18n.js', '/static/focus.js', '/static/notes.js', '/static/whiteboard.js', '/static/native.js', '/static/scrivener.js', '/static/scrivener-codec.js', '/static/background.js', '/static/save-worker.js', '/static/save-tasks.js', '/static/scrivener-format.js', '/static/scrivener-paths.js', '/static/scrivener-ui.js', '/static/locales/pl.js', '/static/locales/en.js', '/static/locales/de.js', '/static/locales/fr.js', '/static/locales/es.js', '/manifest.webmanifest', '/static/icon.svg', '/static/icon-192.png', '/static/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('atrament-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  // Cache only the versioned shell. Source documents are read directly from the selected folder.
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
