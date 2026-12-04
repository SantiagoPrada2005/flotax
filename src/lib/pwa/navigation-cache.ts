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

const INTERVALO_MINIMO_MS = 30_000;
const MAX_CONCURRENTES = 1;
const MAX_RUTAS_POR_CALENTAMIENTO = 4;
const RETRASO_INICIAL_CALENTAMIENTO_MS = 900;
const PAUSA_ENTRE_RUTAS_MS = 750;
const MAX_MODULOS_PRECARGADOS = 24;
const DEBOUNCE_HOVER_PREFETCH_MS = 65;

const almacenMemoria = new AlmacenNavegacionMemoria(12);
const ultimoCalentamiento = new Map<string, number>();
const enProceso = new Set<string>();
const enVueloPorClave = new Map<string, Promise<void>>();
const cola: string[] = [];
const modulosPrecargados = new Set<string>();
let enVuelo = 0;
let generacionCola = 0;
let timerInicioCola: number | undefined;
let timerSiguienteCola: number | undefined;
let visibilityListenerRegistrado = false;
let instantCacheInicializado = false;
let intentPrefetchInicializado = false;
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

const RUTAS_ADMIN_ESCALONADAS: readonly string[] = [
  '/admin/reservas',
  '/admin/flota',
  '/admin/caja',
  '/admin/metricas',
  '/admin',
];
const RUTAS_CLIENTE_ESCALONADAS: readonly string[] = [
  '/catalogo',
  '/reservas',
  '/perfil',
];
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

function pausarColaCalentamiento(): void {
  generacionCola += 1;
  if (typeof window !== 'undefined') {
    if (timerInicioCola !== undefined) {
      window.clearTimeout(timerInicioCola);
      timerInicioCola = undefined;
    }
    if (timerSiguienteCola !== undefined) {
      window.clearTimeout(timerSiguienteCola);
      timerSiguienteCola = undefined;
    }
  }
  cola.length = 0;
  enProceso.clear();
}

function asegurarListenerVisibilidadCola(): void {
  if (typeof document === 'undefined' || visibilityListenerRegistrado) {
    return;
  }
  visibilityListenerRegistrado = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') {
      pausarColaCalentamiento();
    }
  });
}

/**
 * Invalida la caché de navegación en memoria RAM y reinicia el throttle de calentamiento.
 */
export function invalidarCacheNavegacionMemoria(): void {
  pausarColaCalentamiento();
  almacenMemoria.limpiar();
  ultimoCalentamiento.clear();
}

/**
 * Devuelve `true` si la ruta cuenta actualmente con un prefetch en vuelo en red.
 */
export function tienePrefetchEnVuelo(url: string): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const destino = new URL(url, window.location.origin);
    if (destino.origin !== window.location.origin) {
      return false;
    }
    return enVueloPorClave.has(destino.pathname + destino.search);
  } catch {
    return false;
  }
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
 * Devuelve las rutas prioritarias del portal para calentamiento escalonado (1 en 1),
 * excluyendo la ruta actual.
 */
export function rutasCalientes(
  pathname: string,
  autenticado: boolean
): string[] {
  const actual = normalizarPathname(pathname);

  if (!autenticado) {
    return RUTAS_VISITANTE.filter((ruta) => ruta !== actual);
  }

  const base = actual.startsWith('/admin')
    ? RUTAS_ADMIN_ESCALONADAS
    : RUTAS_CLIENTE_ESCALONADAS;

  return base.filter((ruta) => ruta !== actual);
}

export async function prefetchHtml(
  url: string,
  opciones?: { forceNetwork?: boolean }
): Promise<void> {
  if (typeof window === 'undefined' || estaPrerenderizando()) {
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

  const promesaActiva = enVueloPorClave.get(clave);
  if (promesaActiva) {
    return promesaActiva;
  }

  const tarea = (async () => {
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
    } finally {
      enVueloPorClave.delete(clave);
    }
  })();

  enVueloPorClave.set(clave, tarea);
  return tarea;
}

function esEntornoAptoParaCalentamiento(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return false;
  }
  return !estaPrerenderizando() && navigator.onLine && !conexionLenta();
}

async function procesarCola(gen: number): Promise<void> {
  if (gen !== generacionCola || enVuelo >= MAX_CONCURRENTES) {
    return;
  }
  if (!esEntornoAptoParaCalentamiento()) {
    return;
  }

  const url = cola.shift();
  if (!url) {
    return;
  }

  if (tieneSnapshotFresco(url)) {
    enProceso.delete(url);
    void procesarCola(gen);
    return;
  }

  enVuelo += 1;

  try {
    await prefetchHtml(url);
  } finally {
    enVuelo -= 1;
    enProceso.delete(url);
    ultimoCalentamiento.set(url, Date.now());
  }

  if (gen === generacionCola && cola.length > 0 && esEntornoAptoParaCalentamiento()) {
    timerSiguienteCola = window.setTimeout(() => {
      timerSiguienteCola = undefined;
      void procesarCola(gen);
    }, PAUSA_ENTRE_RUTAS_MS);
  }
}

function encolar(url: string): void {
  if (enProceso.has(url) || tieneSnapshotFresco(url)) {
    return;
  }

  const ultimo = ultimoCalentamiento.get(url) ?? 0;
  if (Date.now() - ultimo < INTERVALO_MINIMO_MS) {
    return;
  }

  enProceso.add(url);
  cola.push(url);
}

/**
 * Calienta de forma escalonada (concurrencia 1 y pausa entre rutas) las vistas
 * prioritarias del portal tras hidratar la vista actual.
 * Respeta `saveData`, conexiones 2G, pestaña oculta y modo prerender.
 */
export function prefetchRutasCalientes(
  rutas: readonly string[],
  pathname: string
): void {
  if (!esEntornoAptoParaCalentamiento()) {
    return;
  }

  asegurarListenerVisibilidadCola();
  pausarColaCalentamiento();
  const gen = generacionCola;

  const actual = normalizarPathname(pathname);
  const candidatas = rutas
    .filter(
      (ruta) => normalizarPathname(ruta) !== actual && !tieneSnapshotFresco(ruta)
    )
    .slice(0, MAX_RUTAS_POR_CALENTAMIENTO);

  if (candidatas.length === 0) {
    return;
  }

  const arrancar = () => {
    if (gen !== generacionCola || !esEntornoAptoParaCalentamiento()) {
      return;
    }
    for (const ruta of candidatas) {
      encolar(ruta);
    }
    void procesarCola(gen);
  };

  timerInicioCola = window.setTimeout(() => {
    timerInicioCola = undefined;
    if (gen !== generacionCola || !esEntornoAptoParaCalentamiento()) {
      return;
    }
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(arrancar, { timeout: 1500 });
      return;
    }
    arrancar();
  }, RETRASO_INICIAL_CALENTAMIENTO_MS);
}

/**
 * Unifica el prefetch por intención del usuario (`pointerenter` con debounce, `focusin` y
 * `pointerdown`) sobre enlaces marcados con `data-flotax-prefetch`, pasando siempre por
 * `prefetchHtml()` para deduplicar peticiones concurrentes y respetar `AlmacenNavegacionMemoria`.
 */
export function initIntentPrefetch(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  if (intentPrefetchInicializado) {
    return;
  }
  intentPrefetchInicializado = true;

  let hoverTimer: number | undefined;

  const resolverEnlace = (target: EventTarget | null): HTMLAnchorElement | null => {
    if (!(target instanceof Element)) {
      return null;
    }
    return target.closest('a[data-flotax-prefetch]');
  };

  const disparar = (enlace: HTMLAnchorElement | null) => {
    if (!enlace || !navigator.onLine || conexionLenta() || estaPrerenderizando()) {
      return;
    }
    const href = enlace.getAttribute('href');
    if (!href) {
      return;
    }
    pausarColaCalentamiento();
    void prefetchHtml(href);
  };

  document.addEventListener('pointerover', (event) => {
    const enlace = resolverEnlace(event.target);
    if (!enlace) {
      return;
    }
    if (event.relatedTarget instanceof Node && enlace.contains(event.relatedTarget)) {
      return;
    }
    if (hoverTimer !== undefined) {
      window.clearTimeout(hoverTimer);
    }
    hoverTimer = window.setTimeout(() => {
      hoverTimer = undefined;
      disparar(enlace);
    }, DEBOUNCE_HOVER_PREFETCH_MS);
  });

  document.addEventListener('pointerout', (event) => {
    const enlace = resolverEnlace(event.target);
    if (!enlace || hoverTimer === undefined) {
      return;
    }
    if (event.relatedTarget instanceof Node && enlace.contains(event.relatedTarget)) {
      return;
    }
    window.clearTimeout(hoverTimer);
    hoverTimer = undefined;
  });

  document.addEventListener('focusin', (event) => {
    disparar(resolverEnlace(event.target));
  });

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (hoverTimer !== undefined) {
        window.clearTimeout(hoverTimer);
        hoverTimer = undefined;
      }
      disparar(resolverEnlace(event.target));
    },
    { passive: true }
  );
}

async function aplicarHtmlEnEvento(
  rawEvent: Event & AstroPreparationEventLike,
  html: string,
  estado: 'fresh' | 'stale',
  clave: string,
  originalLoader: () => Promise<void>
): Promise<void> {
  if (rawEvent.signal.aborted) {
    return;
  }
  parserCompartido ??= new DOMParser();
  const parsed = parserCompartido.parseFromString(html, 'text/html');
  parsed.querySelectorAll('noscript').forEach((el) => el.remove());

  if (!parsed.querySelector('[name="astro-view-transitions-enabled"]')) {
    await originalLoader();
    return;
  }

  rawEvent.newDocument = parsed;
  await preloadEstilosFaltantes(parsed);

  if (estado === 'stale' && navigator.onLine && !conexionLenta()) {
    void prefetchHtml(clave, { forceNetwork: true });
  }
}

async function cargarYGuardarConOriginal(
  rawEvent: Event & AstroPreparationEventLike,
  originalLoader: () => Promise<void>
): Promise<void> {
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
}

/**
 * Intercepta `astro:before-preparation` para servir navegaciones GET desde la caché
 * en memoria RAM en 0 ms (con revalidación SWR en segundo plano), adoptar prefetches
 * ya en vuelo sin duplicar peticiones y guardar las rutas visitadas tras su carga en red.
 */
export function initInstantNavigationCache(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  if (instantCacheInicializado) {
    return;
  }
  instantCacheInicializado = true;
  asegurarListenerVisibilidadCola();

  document.addEventListener('astro:before-preparation', (rawEvent) => {
    if (!isPreparationEvent(rawEvent)) {
      return;
    }

    if (rawEvent.formData || rawEvent.to.origin !== window.location.origin) {
      return;
    }

    pausarColaCalentamiento();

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
      rawEvent.loader = () =>
        aplicarHtmlEnEvento(
          rawEvent,
          resultado.html,
          resultado.estado,
          clave,
          originalLoader
        );
      return;
    }

    const promesaEnVuelo = enVueloPorClave.get(clave);
    if (promesaEnVuelo) {
      rawEvent.loader = async () => {
        await promesaEnVuelo;
        if (rawEvent.signal.aborted) {
          return;
        }
        const trasEspera = almacenMemoria.obtener(
          clave,
          leerRevisionCookie(),
          leerContextoActual(),
          Date.now()
        );
        if (trasEspera.estado === 'fresh' || trasEspera.estado === 'stale') {
          await aplicarHtmlEnEvento(
            rawEvent,
            trasEspera.html,
            trasEspera.estado,
            clave,
            originalLoader
          );
          return;
        }
        await cargarYGuardarConOriginal(rawEvent, originalLoader);
      };
      return;
    }

    rawEvent.loader = () => cargarYGuardarConOriginal(rawEvent, originalLoader);
  });
}
