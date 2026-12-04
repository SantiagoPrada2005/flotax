/**
 * Calentamiento de caché HTTP + caché instantánea en memoria para `<ClientRouter />`.
 *
 * Combina:
 * 1. Almacén LRU en memoria RAM (`AlmacenNavegacionMemoria`) que sirve transiciones
 *    en 0 ms vía `event.loader` en `astro:before-preparation`, evitando el límite
 *    de Safari/WebKit con `stale-while-revalidate` y `Vary: Cookie`.
 * 2. Revalidación en segundo plano cuando el snapshot entra en ventana SWR.
 * 3. Invalidación inmediata en O(1) cuando cambia la cookie `flotax_rev` o el
 *    contexto de sesión/portal.
 * 4. Precarga `<link rel="modulepreload">` de las islas `/_astro/*.js` detectadas.
 */

import {
  AlmacenNavegacionMemoria,
  extraerUrlsIslas,
  obtenerVentanaMemoria,
} from './memory-nav-store';
import { COOKIE_REVISION_NAVEGACION } from './revision';

const INTERVALO_MINIMO_MS = 20_000;
const MAX_CONCURRENTES = 2;
const MAX_RUTAS_POR_CALENTAMIENTO = 4;
const MAX_MODULOS_PRECARGADOS = 24;

const almacenMemoria = new AlmacenNavegacionMemoria(12);
const ultimoCalentamiento = new Map<string, number>();
const enProceso = new Set<string>();
const cola: string[] = [];
const modulosPrecargados = new Set<string>();
let enVuelo = 0;
let instantCacheInicializado = false;
let parserCompartido: DOMParser | undefined;

interface ConexionNavegador {
  readonly saveData?: boolean;
  readonly effectiveType?: string;
}

interface NavigatorConConexion extends Navigator {
  readonly connection?: ConexionNavegador;
}

interface DocumentoConPrerender extends Document {
  readonly prerendering?: boolean;
}

interface AstroPreparationEventLike {
  readonly from: URL;
  to: URL;
  newDocument: Document;
  readonly signal: AbortSignal;
  readonly formData: FormData | undefined;
  loader: () => Promise<void>;
  readonly defaultPrevented: boolean;
  preventDefault(): void;
}

const RUTAS_ADMIN: readonly string[] = [
  '/admin',
  '/admin/metricas',
  '/admin/reservas',
  '/admin/flota',
  '/admin/caja',
];
const RUTAS_CLIENTE: readonly string[] = ['/catalogo', '/reservas', '/perfil'];
const RUTAS_VISITANTE: readonly string[] = ['/catalogo'];

function normalizarPathname(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/';
  }

  const sinQuery = pathname.split('?')[0] ?? pathname;
  const sinBarraFinal = sinQuery.endsWith('/')
    ? sinQuery.slice(0, -1)
    : sinQuery;

  return sinBarraFinal === '' ? '/' : sinBarraFinal;
}

function estaPrerenderizando(): boolean {
  const doc: DocumentoConPrerender = document;
  return doc.prerendering === true;
}

function conexionLenta(): boolean {
  const nav: NavigatorConConexion = navigator;
  const conexion = nav.connection;

  if (!conexion) {
    return false;
  }

  if (conexion.saveData) {
    return true;
  }

  return (
    conexion.effectiveType === 'slow-2g' || conexion.effectiveType === '2g'
  );
}

function leerRevisionCookie(): string {
  if (typeof document === 'undefined' || !document.cookie) {
    return '';
  }
  const prefijo = `${COOKIE_REVISION_NAVEGACION}=`;
  const partes = document.cookie.split(';');
  for (const parte of partes) {
    const limpia = parte.trim();
    if (limpia.startsWith(prefijo)) {
      return limpia.slice(prefijo.length);
    }
  }
  return '';
}

function leerContextoActual(): string {
  if (typeof document === 'undefined') {
    return 'false|CLIENTE';
  }
  const autenticado = document.documentElement.dataset.autenticado ?? 'false';
  const modo = document.documentElement.dataset.portalModo ?? 'CLIENTE';
  return `${autenticado}|${modo}`;
}

function precargarModulosIslas(html: string): void {
  if (typeof document === 'undefined' || conexionLenta()) {
    return;
  }
  if (modulosPrecargados.size >= MAX_MODULOS_PRECARGADOS) {
    return;
  }

  const urls = extraerUrlsIslas(html);
  for (const href of urls) {
    if (modulosPrecargados.size >= MAX_MODULOS_PRECARGADOS) {
      break;
    }
    if (modulosPrecargados.has(href)) {
      continue;
    }
    modulosPrecargados.add(href);

    if (document.head.querySelector(`link[rel="modulepreload"][href="${href}"]`)) {
      continue;
    }

    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = href;
    document.head.appendChild(link);
  }
}

function preloadEstilosFaltantes(newDocument: Document): Promise<void[]> {
  const promesas: Promise<void>[] = [];
  for (const el of newDocument.querySelectorAll('head link[rel="stylesheet"]')) {
    const href = el.getAttribute('href');
    if (!href) continue;
    if (!document.head.querySelector(`link[rel="stylesheet"][href="${href}"]`)) {
      const preload = document.createElement('link');
      preload.rel = 'preload';
      preload.as = 'style';
      preload.href = href;
      promesas.push(
        new Promise<void>((resolve) => {
          const finalizar = () => resolve();
          preload.addEventListener('load', finalizar, { once: true });
          preload.addEventListener('error', finalizar, { once: true });
          document.head.appendChild(preload);
        })
      );
    }
  }
  return Promise.all(promesas);
}

function isPreparationEvent(
  event: Event
): event is Event & AstroPreparationEventLike {
  return (
    typeof event === 'object' &&
    event !== null &&
    'from' in event &&
    'to' in event &&
    'loader' in event &&
    'newDocument' in event &&
    'signal' in event &&
    'formData' in event &&
    event.from instanceof URL &&
    event.to instanceof URL &&
    typeof event.loader === 'function'
  );
}

/**
 * Invalida la caché de navegación en memoria RAM y reinicia el throttle de calentamiento.
 */
export function invalidarCacheNavegacionMemoria(): void {
  almacenMemoria.limpiar();
  ultimoCalentamiento.clear();
}

/**
 * Devuelve `true` si la ruta ya cuenta con un snapshot fresco en memoria RAM.
 */
export function tieneSnapshotFresco(url: string): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const destino = new URL(url, window.location.origin);
    if (destino.origin !== window.location.origin) {
      return false;
    }
    const clave = destino.pathname + destino.search;
    const res = almacenMemoria.obtener(
      clave,
      leerRevisionCookie(),
      leerContextoActual(),
      Date.now()
    );
    return res.estado === 'fresh';
  } catch {
    return false;
  }
}

/**
 * Devuelve las rutas que conviene calentar según la pantalla actual y la sesión.
 * Nunca incluye la ruta actual ni rutas de autenticación.
 */
export function rutasCalientes(
  pathname: string,
  autenticado: boolean
): string[] {
  const actual = normalizarPathname(pathname);

  if (!autenticado) {
    return RUTAS_VISITANTE.filter((ruta) => ruta !== actual);
  }

  const base = actual.startsWith('/admin') ? RUTAS_ADMIN : RUTAS_CLIENTE;

  return base.filter((ruta) => ruta !== actual);
}

export async function prefetchHtml(
  url: string,
  opciones?: { forceNetwork?: boolean }
): Promise<void> {
  if (estaPrerenderizando()) {
    return;
  }

  let destino: URL;

  try {
    destino = new URL(url, window.location.origin);
  } catch {
    return;
  }

  if (destino.origin !== window.location.origin) {
    return;
  }

  if (
    !opciones?.forceNetwork &&
    destino.pathname === window.location.pathname &&
    destino.search === window.location.search
  ) {
    return;
  }

  const clave = destino.pathname + destino.search;
  if (!opciones?.forceNetwork) {
    const existente = almacenMemoria.obtener(
      clave,
      leerRevisionCookie(),
      leerContextoActual(),
      Date.now()
    );
    if (existente.estado === 'fresh') {
      return;
    }
  }

  try {
    const respuesta = await fetch(destino.toString(), {
      credentials: 'same-origin',
      headers: { Accept: 'text/html' },
      cache: opciones?.forceNetwork ? 'no-cache' : 'default',
    });

    if (!respuesta.ok || respuesta.redirected) {
      return;
    }

    const tipo = respuesta.headers.get('content-type') ?? '';

    if (!tipo.toLowerCase().includes('text/html')) {
      return;
    }

    const html = await respuesta.text();
    if (obtenerVentanaMemoria(destino.pathname)) {
      almacenMemoria.guardar(
        clave,
        html,
        leerRevisionCookie(),
        leerContextoActual(),
        Date.now()
      );
      precargarModulosIslas(html);
    }
  } catch {
    // El calentamiento es best-effort: nunca debe romper la navegación.
  }
}

async function procesarCola(): Promise<void> {
  if (enVuelo >= MAX_CONCURRENTES) {
    return;
  }

  const url = cola.shift();

  if (!url) {
    return;
  }

  enVuelo += 1;

  try {
    await prefetchHtml(url);
  } finally {
    enVuelo -= 1;
    enProceso.delete(url);
    ultimoCalentamiento.set(url, Date.now());
    void procesarCola();
  }
}

function encolar(url: string): void {
  if (enProceso.has(url)) {
    return;
  }

  const ultimo = ultimoCalentamiento.get(url) ?? 0;

  if (Date.now() - ultimo < INTERVALO_MINIMO_MS) {
    return;
  }

  enProceso.add(url);
  cola.push(url);
  void procesarCola();
}

/**
 * Calienta las rutas principales del portal después de que la página esté ociosa.
 * Respeta `saveData`, conexiones 2G y el modo prerender.
 */
export function prefetchRutasCalientes(
  rutas: readonly string[],
  pathname: string
): void {
  if (typeof window === 'undefined') {
    return;
  }

  if (estaPrerenderizando() || !navigator.onLine || conexionLenta()) {
    return;
  }

  const actual = normalizarPathname(pathname);

  const candidatas = rutas
    .filter((ruta) => normalizarPathname(ruta) !== actual)
    .slice(0, MAX_RUTAS_POR_CALENTAMIENTO);

  if (candidatas.length === 0) {
    return;
  }

  const ejecutar = () => {
    for (const ruta of candidatas) {
      encolar(ruta);
    }
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(ejecutar, { timeout: 2000 });
    return;
  }

  window.setTimeout(ejecutar, 500);
}

/**
 * Intercepta `astro:before-preparation` para servir navegaciones GET desde la caché
 * en memoria RAM en 0 ms (con revalidación SWR en segundo plano) y guardar
 * automáticamente las rutas visitadas tras su carga en red.
 */
export function initInstantNavigationCache(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  if (instantCacheInicializado) {
    return;
  }
  instantCacheInicializado = true;

  document.addEventListener('astro:before-preparation', (rawEvent) => {
    if (!isPreparationEvent(rawEvent)) {
      return;
    }

    if (rawEvent.formData || rawEvent.to.origin !== window.location.origin) {
      return;
    }

    if (!obtenerVentanaMemoria(rawEvent.to.pathname)) {
      return;
    }

    const clave = rawEvent.to.pathname + rawEvent.to.search;
    const revisionActual = leerRevisionCookie();
    const contextoActual = leerContextoActual();
    const resultado = almacenMemoria.obtener(
      clave,
      revisionActual,
      contextoActual,
      Date.now()
    );
    const originalLoader = rawEvent.loader;

    if (resultado.estado === 'fresh' || resultado.estado === 'stale') {
      rawEvent.loader = async () => {
        if (rawEvent.signal.aborted) {
          return;
        }
        parserCompartido ??= new DOMParser();
        const parsed = parserCompartido.parseFromString(resultado.html, 'text/html');
        parsed.querySelectorAll('noscript').forEach((el) => el.remove());

        if (!parsed.querySelector('[name="astro-view-transitions-enabled"]')) {
          await originalLoader();
          return;
        }

        rawEvent.newDocument = parsed;
        await preloadEstilosFaltantes(parsed);

        if (resultado.estado === 'stale' && navigator.onLine && !conexionLenta()) {
          void prefetchHtml(clave, { forceNetwork: true });
        }
      };
      return;
    }

    rawEvent.loader = async () => {
      await originalLoader();
      if (
        rawEvent.defaultPrevented ||
        rawEvent.signal.aborted ||
        !rawEvent.newDocument
      ) {
        return;
      }

      if (
        !obtenerVentanaMemoria(rawEvent.to.pathname) ||
        !rawEvent.newDocument.querySelector('[name="astro-view-transitions-enabled"]')
      ) {
        return;
      }

      const claveFinal = rawEvent.to.pathname + rawEvent.to.search;
      const htmlCapturado = `<!doctype html>${rawEvent.newDocument.documentElement.outerHTML}`;
      almacenMemoria.guardar(
        claveFinal,
        htmlCapturado,
        leerRevisionCookie(),
        leerContextoActual(),
        Date.now()
      );
      precargarModulosIslas(htmlCapturado);
    };
  });
}
