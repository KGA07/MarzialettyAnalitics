// ============================================
// SERVICE WORKER - Marzialetty Analitic v3.5
// Estrategia: cache-first para CDNs, network-first
// para contenido propio con respaldo offline,
// network-only para la API del chat.
// ============================================

const CACHE = 'marzialetty-v3.5';
const CDN = [
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  // PDF ejecutivo (se cargan bajo demanda la primera vez)
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll([
        '/',
        '/index.html',
        '/favicon.svg',
        '/manifest.webmanifest',
        '/styles.css',
        '/theme.css',
        '/fonts.css',
        '/fonts/inter-latin-300-normal.woff2',
        '/fonts/inter-latin-400-normal.woff2',
        '/fonts/inter-latin-600-normal.woff2',
        '/fonts/inter-latin-700-normal.woff2',
        '/fonts/inter-latin-800-normal.woff2',
        '/js/comun.js',
        '/js/preferencias.js',
        '/js/persistencia.js',
        '/js/tabla-pro.js',
        '/js/informe-pdf.js',
        '/js/chat-contextos.js',
        '/js/xlsx-worker.js',
        '/js/exportar-excel.js',
        '/groq-chat.js',
        '/ventas/ventas.html',
        '/ventas/ventas.css',
        '/ventas/ventas.js',
        '/costos/costos.html',
        '/costos/costos.css',
        '/costos/costos.js',
        '/stock/stock.html',
        '/stock/stock.css',
        '/stock/stock.js',
        '/Dashboard/dashboard.html',
        '/Dashboard/dashboard.css',
        '/Dashboard/dashboard.js',
        '/Dashboard/data-manager.js',
        '/configuracion/configuracion.html',
        '/configuracion/configuracion.css',
        '/configuracion/configuracion.js'
      ]).catch(() => {}) // si algo falta, no bloquea la instalación
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((claves) =>
      Promise.all(claves.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Nunca cachear la API ni métodos que no sean GET
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;

  // CDNs: cache primero, red como respaldo
  if (url.origin !== location.origin) {
    if (!CDN.some(c => url.href === c)) return;
    event.respondWith(
      caches.match(url.href).then(cached =>
        cached ||
        fetch(event.request).then(resp => {
          const copia = resp.clone();
          caches.open(CACHE).then(cache => cache.put(url.href, copia));
          return resp;
        }).catch(() => cached)
      )
    );
    return;
  }

  // Mismo origen: red primero con respaldo de cache (contenido propio siempre fresco)
  event.respondWith(
    fetch(event.request)
      .then(resp => {
        const copia = resp.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copia));
        return resp;
      })
      .catch(() => caches.match(event.request).then(cached => cached || caches.match('/')))
  );
});
