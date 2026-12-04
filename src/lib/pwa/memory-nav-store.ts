/**
 * Almacén puro en memoria RAM para navegación instantánea SPA (<ClientRouter />).
 *
 * No usa almacenamiento persistente ni DOM: vive únicamente durante la sesión de
 * la pestaña/PWA y se invalida automáticamente cuando cambia `flotax_rev` o el
 * contexto de autenticación/portal.
 */

export interface SnapshotNavegacion {
  readonly html: string;
  readonly guardadoEn: number;
  readonly revision: string;
  readonly contexto: string;
}

export interface VentanaMemoria {
  readonly frescoMs: number;
  readonly swrMs: number;
}

export type EstadoSnapshot =
  | { readonly estado: 'fresh' | 'stale'; readonly html: string }
  | { readonly estado: 'miss' };

const VENTANA_CATALOGO: VentanaMemoria = {
  frescoMs: 60_000,
  swrMs: 300_000,
};

const VENTANA_PRIVADA: VentanaMemoria = {
  frescoMs: 30_000,
  swrMs: 180_000,
};

const RUTAS_EXCLUIDAS_EXACTAS: ReadonlySet<string> = new Set([
  '/login',
  '/registro',
  '/home',
  '/404',
  '/500',
  '/error',
  '/offline',
  '/admin/flota/nuevo',
]);

function normalizarRuta(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/';
  }
  const sinQuery = pathname.split('?')[0] ?? pathname;
  const sinBarra = sinQuery.endsWith('/') ? sinQuery.slice(0, -1) : sinQuery;
  return sinBarra === '' ? '/' : sinBarra;
}

/**
 * Resuelve la ventana de caché en memoria para una ruta.
 * Devuelve `null` para rutas de autenticación, endpoints, acciones o formularios/wizards mutables.
 */
export function obtenerVentanaMemoria(pathname: string): VentanaMemoria | null {
  const ruta = normalizarRuta(pathname);

  if (RUTAS_EXCLUIDAS_EXACTAS.has(ruta)) {
    return null;
  }

  if (
    ruta.startsWith('/api/') ||
    ruta.startsWith('/_actions/') ||
    ruta.startsWith('/_astro/') ||
    ruta.startsWith('/alquilar/') ||
    ruta === '/alquilar' ||
    ruta.endsWith('/entrega') ||
    (ruta.startsWith('/admin/flota/') &&
      (ruta.endsWith('/editar') || ruta.endsWith('/disponibilidad')))
  ) {
    return null;
  }

  if (
    ruta === '/' ||
    ruta === '/catalogo' ||
    ruta.startsWith('/catalogo/') ||
    ruta.startsWith('/c/') ||
    ruta.startsWith('/vehiculos/')
  ) {
    return VENTANA_CATALOGO;
  }

  if (
    ruta === '/admin' ||
    ruta.startsWith('/admin/') ||
    ruta === '/reservas' ||
    ruta.startsWith('/reservas/') ||
    ruta === '/perfil' ||
    ruta.startsWith('/perfil/') ||
    ruta === '/notificaciones' ||
    ruta.startsWith('/notificaciones/') ||
    ruta === '/configuracion'
  ) {
    return VENTANA_PRIVADA;
  }

  return null;
}

function extraerPathnameDeClave(clave: string): string {
  const idx = clave.indexOf('?');
  return idx === -1 ? clave : clave.slice(0, idx);
}

/**
 * Extrae URLs únicas de módulos de islas Astro (`/_astro/*.js`) desde un documento HTML SSR.
 */
export function extraerUrlsIslas(html: string): string[] {
  const urls = new Set<string>();
  const regex = /(?:component-url|renderer-url)=["'](\/_astro\/[^"']+\.js)["']/g;
  let match: RegExpExecArray | null = regex.exec(html);

  while (match !== null) {
    const url = match[1];
    if (url) {
      urls.add(url);
    }
    match = regex.exec(html);
  }

  return Array.from(urls);
}

/**
 * Caché LRU en memoria RAM con invalidación O(1) por cambio de revisión o contexto.
 */
export class AlmacenNavegacionMemoria {
  private readonly maxEntradas: number;
  private readonly entradas = new Map<string, SnapshotNavegacion>();
  private ultimaRevision = '';
  private ultimoContexto = '';

  constructor(maxEntradas: number = 12) {
    this.maxEntradas = Math.max(1, maxEntradas);
  }

  get size(): number {
    return this.entradas.size;
  }

  limpiar(): void {
    this.entradas.clear();
  }

  private sincronizarEntorno(revisionActual: string, contextoActual: string): void {
    if (
      (this.ultimaRevision !== '' && this.ultimaRevision !== revisionActual) ||
      (this.ultimoContexto !== '' && this.ultimoContexto !== contextoActual)
    ) {
      this.entradas.clear();
    }
    this.ultimaRevision = revisionActual;
    this.ultimoContexto = contextoActual;
  }

  obtener(
    clave: string,
    revisionActual: string,
    contextoActual: string,
    ahora: number = Date.now()
  ): EstadoSnapshot {
    this.sincronizarEntorno(revisionActual, contextoActual);

    const pathname = extraerPathnameDeClave(clave);
    const ventana = obtenerVentanaMemoria(pathname);
    if (!ventana) {
      return { estado: 'miss' };
    }

    const entrada = this.entradas.get(clave);
    if (!entrada) {
      return { estado: 'miss' };
    }

    if (
      entrada.revision !== revisionActual ||
      entrada.contexto !== contextoActual
    ) {
      this.entradas.delete(clave);
      return { estado: 'miss' };
    }

    const edad = ahora - entrada.guardadoEn;
    if (edad > ventana.swrMs) {
      this.entradas.delete(clave);
      return { estado: 'miss' };
    }

    // Refrescar orden LRU
    this.entradas.delete(clave);
    this.entradas.set(clave, entrada);

    return {
      estado: edad <= ventana.frescoMs ? 'fresh' : 'stale',
      html: entrada.html,
    };
  }

  guardar(
    clave: string,
    html: string,
    revisionActual: string,
    contextoActual: string,
    ahora: number = Date.now()
  ): boolean {
    this.sincronizarEntorno(revisionActual, contextoActual);

    const pathname = extraerPathnameDeClave(clave);
    if (!obtenerVentanaMemoria(pathname)) {
      return false;
    }

    if (this.entradas.has(clave)) {
      this.entradas.delete(clave);
    }

    this.entradas.set(clave, {
      html,
      guardadoEn: ahora,
      revision: revisionActual,
      contexto: contextoActual,
    });

    while (this.entradas.size > this.maxEntradas) {
      const claveMasAntigua = this.entradas.keys().next().value;
      if (claveMasAntigua === undefined) {
        break;
      }
      this.entradas.delete(claveMasAntigua);
    }

    return true;
  }
}
