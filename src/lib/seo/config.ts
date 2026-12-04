/**
 * Configuración canónica de SEO técnico, normalización de URLs e indexabilidad por entorno.
 * Este módulo es puro (sin dependencias de Astro ni Cloudflare runtime) para pruebas deterministas.
 */

export const CANONICAL_SITE_URL = 'https://flotax.innovaweb.pro';
export const CANONICAL_HOSTNAME = 'flotax.innovaweb.pro';

export const CANONICAL_BUSINESS_STREET = 'Av. El Poblado #10-45';
export const CANONICAL_BUSINESS_CITY = 'Medellín';
export const CANONICAL_BUSINESS_REGION = 'Antioquia';
export const CANONICAL_BUSINESS_ADDRESS = `${CANONICAL_BUSINESS_STREET}, ${CANONICAL_BUSINESS_CITY}, ${CANONICAL_BUSINESS_REGION}, Colombia`;
export const CANONICAL_BUSINESS_PHONE = '+57 300 450 8890';
export const CANONICAL_BUSINESS_PHONE_TEL = '+573004508890';

export const DEFAULT_OG_IMAGE_PATH = '/images/landing/og-flotax.jpg';
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;
export const DEFAULT_OG_IMAGE_TYPE = 'image/jpeg';

const PRIVATE_EXACT_PATHS: ReadonlySet<string> = new Set([
  '/login',
  '/registro',
  '/home',
  '/animacion',
  '/offline',
  '/404',
  '/500',
  '/error',
  '/configuracion',
  '/notificaciones',
  '/perfil',
  '/reservas',
  '/alquilar',
  '/admin',
]);

const PRIVATE_PREFIXES: readonly string[] = [
  '/admin/',
  '/reservas/',
  '/alquilar/',
  '/perfil/',
  '/configuracion/',
  '/notificaciones/',
  '/login/',
  '/registro/',
  '/_actions/',
];

/**
 * Resuelve la URL base canónica normalizada (sin barra final).
 */
export function resolveSiteUrl(site?: URL | string | null): string {
  const raw =
    typeof site === 'string'
      ? site.trim()
      : site instanceof URL
        ? site.toString()
        : '';
  const base = raw || CANONICAL_SITE_URL;
  return base.replace(/\/+$/, '');
}

/**
 * Determina si el entorno y host actual corresponden al dominio canónico de producción.
 * Bloquea explícitamente `preview.flotax.innovaweb.pro`, `localhost` y subdominios `*.workers.dev`.
 */
export function esEntornoIndexable(
  requestUrl: URL | string,
  appEnv?: string | null
): boolean {
  if (appEnv?.trim().toLowerCase() === 'preview') {
    return false;
  }

  try {
    const parsed =
      requestUrl instanceof URL ? requestUrl : new URL(requestUrl, CANONICAL_SITE_URL);
    return parsed.hostname.toLowerCase() === CANONICAL_HOSTNAME;
  } catch {
    return false;
  }
}

/**
 * Normaliza una ruta o URL a formato canónico absoluto (sin query, hash ni trailing slash salvo `/`).
 */
export function normalizarUrlCanonica(
  pathnameOrUrl: string,
  siteUrl: string = CANONICAL_SITE_URL
): string {
  const base = resolveSiteUrl(siteUrl);
  try {
    const parsed = new URL(pathnameOrUrl, `${base}/`);
    const rutaSinBarra =
      parsed.pathname === '/'
        ? '/'
        : parsed.pathname.replace(/\/+$/, '') || '/';
    return rutaSinBarra === '/' ? `${base}/` : `${base}${rutaSinBarra}`;
  } catch {
    const limpia = pathnameOrUrl.split('?')[0]?.split('#')[0] ?? '/';
    const conBarra = limpia.startsWith('/') ? limpia : `/${limpia}`;
    const ruta = conBarra === '/' ? '/' : conBarra.replace(/\/+$/, '') || '/';
    return ruta === '/' ? `${base}/` : `${base}${ruta}`;
  }
}

/**
 * Determina si una ruta corresponde a un área privada, transaccional o técnica
 * que siempre debe forzar `noindex, nofollow`.
 */
export function esRutaPrivadaNoIndex(pathname: string): boolean {
  const sinQuery = pathname.split('?')[0] ?? pathname;
  const normalizada =
    sinQuery === '/' ? '/' : sinQuery.replace(/\/+$/, '') || '/';

  if (PRIVATE_EXACT_PATHS.has(normalizada)) {
    return true;
  }

  if (PRIVATE_PREFIXES.some((prefix) => normalizada.startsWith(prefix))) {
    return true;
  }

  if (
    (normalizada === '/api' || normalizada.startsWith('/api/')) &&
    !normalizada.startsWith('/api/multimedia/vehiculos/')
  ) {
    return true;
  }

  return false;
}

/**
 * Formatea un título SEO dentro del límite recomendado (≤60 caracteres),
 * garantizando presencia limpia de la marca `| FlotaX`.
 */
export function formatearTituloSeo(titulo: string, maxLen = 60): string {
  const limpio = titulo.replace(/\s+/g, ' ').trim();
  if (!limpio) {
    return 'Alquiler de Vehículos en Colombia | FlotaX';
  }

  const contieneMarca = /\bFlotaX\b/i.test(limpio);
  const sufijo = ' | FlotaX';

  if (contieneMarca) {
    if (limpio.length <= maxLen) return limpio;
    const baseSinMarca = limpio
      .replace(/\s*[|·—-]\s*FlotaX\s*$/i, '')
      .trim();
    return truncarPorPalabra(baseSinMarca, maxLen - sufijo.length) + sufijo;
  }

  if (limpio.length + sufijo.length <= maxLen) {
    return `${limpio}${sufijo}`;
  }

  return truncarPorPalabra(limpio, maxLen - sufijo.length) + sufijo;
}

/**
 * Formatea una meta descripción SEO humana entre 120 y 158 caracteres sin cortes bruscos.
 */
export function formatearDescripcionSeo(desc: string, maxLen = 158): string {
  const limpia = desc.replace(/\s+/g, ' ').trim();
  if (limpia.length <= maxLen) {
    return limpia;
  }
  return `${truncarPorPalabra(limpia, maxLen - 1)}…`;
}

function truncarPorPalabra(texto: string, maxLen: number): string {
  if (maxLen <= 0) return '';
  if (texto.length <= maxLen) return texto;
  const corte = texto.slice(0, maxLen);
  const ultimoEspacio = corte.lastIndexOf(' ');
  const base = ultimoEspacio > Math.floor(maxLen * 0.5) ? corte.slice(0, ultimoEspacio) : corte;
  return base.replace(/[.,;:—–-]+$/, '').trim();
}

/**
 * Escapa caracteres reservados XML para prevenir ruptura de sitemaps.
 */
export function escaparXml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Deduce el MIME type de una imagen Open Graph según su extensión o ruta.
 */
export function resolverTipoImagenOg(imageUrl: string): string {
  const pathLower = imageUrl.split('?')[0]?.toLowerCase() ?? '';
  if (pathLower.endsWith('.png')) return 'image/png';
  if (pathLower.endsWith('.webp')) return 'image/webp';
  if (pathLower.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}
