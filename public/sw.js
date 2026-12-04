/**
 * FlotaX — Service Worker Canónico para Edge SSR (Astro 7 + Cloudflare Workers)
 *
 * Estrategia de Caché Diferenciada (v5 Multi-Bucket con Evicción LRU):
 * 1. BYPASS ESTRICTO: Peticiones no-GET, /_actions/*, /api/auth/* y cualquier /api/* privada.
 * 2. CACHE-FIRST (flotax-immutable-v5): Chunks con hash y fuentes (/_astro/*, /fonts/*).
 * 3. STALE-WHILE-REVALIDATE (flotax-assets-v5): Íconos, imágenes estáticas y manifiesto.
 * 4. STALE-WHILE-REVALIDATE + LRU (flotax-media-v5): Fotos públicas de catálogo
 *    (/api/multimedia/vehiculos/* sin header Range). Evidencia privada y video en bypass.
 * 5. NETWORK-FIRST + NAVIGATION PRELOAD (flotax-pages-v5): Solo HTML público de catálogo
 *    (/catalogo, /c/, /vehiculos/, /offline); el HTML privado nunca entra en Cache Storage.
 */

const CACHE_IMMUTABLE = 'flotax-immutable-v5';
const CACHE_ASSETS = 'flotax-assets-v5';
const CACHE_MEDIA = 'flotax-media-v5';
const CACHE_PAGES = 'flotax-pages-v5';

const ACTIVE_CACHES = [
  CACHE_IMMUTABLE,
  CACHE_ASSETS,
  CACHE_MEDIA,
  CACHE_PAGES,
];

const MAX_ENTRIES = {
  [CACHE_IMMUTABLE]: 120,
  [CACHE_ASSETS]: 60,
  [CACHE_MEDIA]: 60,
  [CACHE_PAGES]: 25,
};

const PRECACHE_IMMUTABLE = [
  '/fonts/inter-latin.woff2',
  '/fonts/space-grotesk-latin.woff2',
];

const PRECACHE_ASSETS = [
  '/manifest.webmanifest',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

const PRECACHE_PAGES = ['/offline'];

const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#111827" />
  <title>Sin conexión a internet — Modo Autónomo · FlotaX</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
    body {
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px 16px;
      background-color: #111827;
      color: #EDEDED;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
    }
    .shell {
      width: 100%;
      max-width: 456px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .pill-status {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      padding: 6px 14px;
      border-radius: 9999px;
      background: #1F2937;
      border: 1px solid #4B5563;
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #EDEDED;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #EDEDED;
      animation: pulseDot 1.6s ease-in-out infinite;
    }
    .pill-ping {
      display: inline-flex;
      align-items: center;
      min-height: 32px;
      padding: 6px 12px;
      border-radius: 9999px;
      background: #1F2937;
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 10px;
      font-weight: 700;
      color: #9CA3AF;
    }
    .sonar-stage {
      position: relative;
      height: 220px;
      width: 100%;
      border-radius: 28px;
      background: #111827;
      border: 1px solid #4B5563;
      padding: 18px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      overflow: hidden;
    }
    .sonar-bg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .sonar-ring {
      transform-origin: 228px 110px;
      animation: sonarWave 2.6s cubic-bezier(0.16, 1, 0.3, 1) infinite;
    }
    .hud-row {
      position: relative;
      z-index: 2;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 10px;
      font-weight: 700;
    }
    .core-badge {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 14px;
      background: #1F2937;
      border: 1.5px solid #EDEDED;
      border-radius: 22px;
      padding: 14px 22px;
    }
    .core-title {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #EDEDED;
    }
    .core-sub {
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 9px;
      font-weight: 700;
      color: #9CA3AF;
      margin-top: 2px;
    }
    .hud-bottom {
      position: relative;
      z-index: 2;
      background: #EDEDED;
      color: #111827;
      border-radius: 8px;
      padding: 5px 12px;
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
    }
    .card {
      width: 100%;
      background: #1F2937;
      border: 1px solid #4B5563;
      border-radius: 28px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    h1 {
      font-size: 22px;
      font-weight: 800;
      line-height: 1.15;
      color: #EDEDED;
    }
    p {
      font-size: 13px;
      line-height: 1.45;
      color: #9CA3AF;
    }
    .cache-box {
      background: #111827;
      border: 1px solid #4B5563;
      border-radius: 16px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .cache-label {
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #9CA3AF;
    }
    .cache-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .cache-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      border-radius: 10px;
      background: #1F2937;
      border: 1px solid #4B5563;
      color: #EDEDED;
      text-decoration: none;
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 11px;
      font-weight: 700;
    }
    .btn-primary {
      width: 100%;
      min-height: 48px;
      border: none;
      border-radius: 9999px;
      background: #EDEDED;
      color: #111827;
      font-size: 14px;
      font-weight: 800;
      cursor: pointer;
    }
    .btn-secondary {
      width: 100%;
      min-height: 46px;
      border: 1px solid #4B5563;
      border-radius: 9999px;
      background: #111827;
      color: #EDEDED;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.35; }
    }
    @keyframes sonarWave {
      0% { transform: scale(0.65); opacity: 0.7; }
      100% { transform: scale(1.35); opacity: 0; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <div class="topbar">
      <div class="pill-status">
        <span class="dot"></span>
        <span>SIN SEÑAL · MODO AUTÓNOMO</span>
      </div>
      <div class="pill-ping" id="ping-label">AUTO-PING · 5S</div>
    </div>

    <div class="sonar-stage">
      <svg class="sonar-bg" viewBox="0 0 456 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <circle cx="228" cy="110" r="50" fill="none" stroke="#4B5563" stroke-width="1.2" />
        <circle cx="228" cy="110" r="80" fill="none" stroke="#9CA3AF" stroke-width="1.5" class="sonar-ring" />
        <circle cx="228" cy="110" r="106" fill="none" stroke="#4B5563" stroke-width="1" stroke-dasharray="6 6" />
        <path d="M 12 110 Q 36 88, 60 110 T 108 110 T 142 110" fill="none" stroke="#EDEDED" stroke-width="2" stroke-opacity="0.75" />
        <line x1="146" y1="110" x2="310" y2="110" stroke="#4B5563" stroke-width="1.5" stroke-dasharray="4 4" />
        <path d="M 314 110 Q 338 88, 362 110 T 410 110 T 444 110" fill="none" stroke="#EDEDED" stroke-width="2" stroke-opacity="0.75" />
      </svg>

      <div class="hud-row">
        <span style="color:#9CA3AF">CARRIER: 0.0 KB/S · LINK DOWN</span>
        <span style="color:#EDEDED">SW CACHE: ACTIVO</span>
      </div>

      <div class="core-badge">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#EDEDED" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="2" y1="2" x2="22" y2="22" />
          <path d="M8.5 16.5a5 5 0 0 1 7 0" />
          <path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
          <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
          <path d="M16.85 11.25a10 10 0 0 1 2.22 1.68" />
          <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
          <line x1="12" y1="20" x2="12.01" y2="20" />
        </svg>
        <div>
          <div class="core-title">ENLACE CAÍDO</div>
          <div class="core-sub">ESPERANDO RED MÓVIL / WI-FI</div>
        </div>
      </div>

      <div class="hud-bottom">RECONEXIÓN AUTOMÁTICA AL DETECTAR SEÑAL</div>
    </div>

    <div class="card">
      <h1>Sin conexión a internet en este momento</h1>
      <p>Verifica tu señal móvil o Wi-Fi en el patio. No cierres la aplicación: FlotaX sincronizará la disponibilidad en cuanto regrese la conexión.</p>

      <div class="cache-box">
        <span class="cache-label">VISTA PÚBLICA DISPONIBLE EN DISPOSITIVO (CACHÉ LOCAL)</span>
        <div class="cache-grid" style="grid-template-columns: 1fr;">
          <a class="cache-pill" href="/catalogo">Explorar catálogo guardado (/catalogo)</a>
        </div>
      </div>

      <button type="button" class="btn-primary" onclick="window.location.reload()">Reintentar conexión ahora ↻</button>
      <button type="button" class="btn-secondary" onclick="window.history.length > 1 ? window.history.back() : (window.location.href = '/catalogo')">Abrir última vista guardada</button>
    </div>
  </div>
  <script>
    window.addEventListener('online', function () {
      window.location.reload();
    });
    var sec = 5;
    var el = document.getElementById('ping-label');
    setInterval(function () {
      sec = sec <= 1 ? 5 : sec - 1;
      if (el) el.textContent = 'AUTO-PING · ' + sec + 'S';
      if (sec === 5 && navigator.onLine) {
        window.location.reload();
      }
    }, 1000);
  </script>
</body>
</html>`;

async function recortarCache(cacheName, maxEntries) {
  if (!maxEntries || maxEntries <= 0) {
    return;
  }
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    const exceso = keys.length - maxEntries;
    if (exceso > 0) {
      await Promise.all(keys.slice(0, exceso).map((key) => cache.delete(key)));
    }
  } catch {
    // Mejor esfuerzo: no interrumpir la respuesta si falla el recorte
  }
}

async function cachePutConLimite(cacheName, request, response) {
  if (!response || response.status !== 200 || response.type === 'opaque') {
    return;
  }
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response);
    await recortarCache(cacheName, MAX_ENTRIES[cacheName]);
  } catch {
    // Ignorar errores de cuota en dispositivos con almacenamiento restringido
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_IMMUTABLE).then((cache) => cache.addAll(PRECACHE_IMMUTABLE)),
      caches.open(CACHE_ASSETS).then((cache) => cache.addAll(PRECACHE_ASSETS)),
      caches.open(CACHE_PAGES).then((cache) => cache.addAll(PRECACHE_PAGES)),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => !ACTIVE_CACHES.includes(key))
              .map((staleKey) => caches.delete(staleKey))
          )
        ),
      self.registration.navigationPreload?.enable().catch(() => undefined),
    ]).then(() => self.clients.claim())
  );
});

function esHtmlPublicoCacheable(pathname) {
  return (
    pathname === '/catalogo' ||
    pathname.startsWith('/catalogo/') ||
    pathname.startsWith('/c/') ||
    pathname.startsWith('/vehiculos/') ||
    pathname === '/offline'
  );
}

function esAssetInmutable(pathname) {
  return pathname.startsWith('/_astro/') || pathname.startsWith('/fonts/');
}

function esAssetPublicoRevalidable(pathname) {
  return (
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/images/') ||
    pathname === '/favicon.svg' ||
    pathname === '/apple-touch-icon.png' ||
    pathname === '/manifest.webmanifest'
  );
}

function esMultimediaCatalogoCacheable(pathname, request) {
  return pathname.startsWith('/api/multimedia/vehiculos/') && !request.headers.has('range');
}

function responderStaleWhileRevalidate(event, cacheName, request) {
  return caches.open(cacheName).then((cache) =>
    cache.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            event.waitUntil(
              cachePutConLimite(cacheName, request, networkResponse.clone())
            );
          }
          return networkResponse;
        })
        .catch(
          () =>
            cachedResponse ||
            new Response('', { status: 504, statusText: 'Offline' })
        );

      if (cachedResponse) {
        event.waitUntil(fetchPromise);
        return cachedResponse;
      }

      return fetchPromise;
    })
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // 1. Nunca interceptar mutaciones ni métodos distintos de GET
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (!isSameOrigin) {
    return;
  }

  // 2. Bypass estricto para Astro Server Actions y rutas /api/* excepto fotos públicas de catálogo
  const esMediaCatalogo = esMultimediaCatalogoCacheable(url.pathname, request);
  if (url.pathname.startsWith('/_actions/') || (url.pathname.startsWith('/api/') && !esMediaCatalogo)) {
    return;
  }

  // 3. Stale-While-Revalidate con LRU para fotografías públicas del catálogo en R2
  if (esMediaCatalogo) {
    event.respondWith(responderStaleWhileRevalidate(event, CACHE_MEDIA, request));
    return;
  }

  // 4. Cache-First con LRU para chunks con hash (/_astro/*) y fuentes locales
  if (esAssetInmutable(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_IMMUTABLE).then((cache) =>
        cache.match(request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return fetch(request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              event.waitUntil(
                cachePutConLimite(CACHE_IMMUTABLE, request, networkResponse.clone())
              );
            }
            return networkResponse;
          });
        })
      )
    );
    return;
  }

  // 5. Stale-While-Revalidate para assets estáticos sin hash (/icons/*, /images/*, manifiesto)
  if (esAssetPublicoRevalidable(url.pathname)) {
    event.respondWith(responderStaleWhileRevalidate(event, CACHE_ASSETS, request));
    return;
  }

  // 6. Network-First para documentos HTML. Solo se cachea HTML público de catálogo:
  // las páginas privadas (admin, reservas, perfil) nunca se guardan en Cache Storage.
  const acceptHeader = request.headers.get('accept') || '';
  if (request.mode === 'navigate' || acceptHeader.includes('text/html')) {
    event.respondWith(
      (async () => {
        let preloadResponse;

        if (request.mode === 'navigate') {
          try {
            preloadResponse = await event.preloadResponse;
          } catch {
            preloadResponse = undefined;
          }
        }

        const networkResponse = preloadResponse || (await fetch(request));

        if (
          networkResponse &&
          networkResponse.status === 200 &&
          !networkResponse.redirected &&
          esHtmlPublicoCacheable(url.pathname)
        ) {
          event.waitUntil(
            cachePutConLimite(CACHE_PAGES, request, networkResponse.clone())
          );
        }

        return networkResponse;
      })().catch(async () => {
        const cachedPage = await caches.match(request);
        if (cachedPage) {
          return cachedPage;
        }
        const offlineCachedRoute = await caches.match('/offline');
        if (offlineCachedRoute) {
          return offlineCachedRoute;
        }
        return new Response(OFFLINE_FALLBACK_HTML, {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      })
    );
  }
});

/**
 * Web Push: muestra la notificación del sistema y avisa a las pestañas abiertas
 * para que refresquen el contador de la campana.
 */
self.addEventListener('push', (event) => {
  let datos = {};
  try {
    datos = event.data ? event.data.json() : {};
  } catch {
    datos = {};
  }

  const titulo = datos.titulo || 'FlotaX';
  const opciones = {
    body: datos.detalle || 'Tienes una novedad en FlotaX.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: datos.id || 'flotax-notificacion',
    renotify: Boolean(datos.urgente),
    data: { href: datos.href || '/notificaciones' },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(titulo, opciones),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
        ventanas.forEach((ventana) => ventana.postMessage({ type: 'flotax:notificacion-nueva' }));
      }),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = new URL(event.notification.data?.href || '/notificaciones', self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((ventana) => new URL(ventana.url).origin === self.location.origin);
      if (abierta) {
        return abierta.focus().then(() => abierta.navigate(destino));
      }
      return self.clients.openWindow(destino);
    })
  );
});
