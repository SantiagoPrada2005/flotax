import type { AppDb } from '@/lib/db';
import { localesAlquiler, vehiculos } from '@/db/schema';
import type { LocalPublicoContexto } from '@/lib/flota/locales-captacion';
import type { VehiculoItem } from '@/lib/flota/types';
import { mapD1ToVehiculoItem } from '@/lib/flota/repositorio';
import { and, eq, ne } from 'drizzle-orm';
import {
  CANONICAL_SITE_URL,
  esEntornoIndexable,
  escaparXml,
  normalizarUrlCanonica,
  resolveSiteUrl,
} from './config';
import { calcularSegmentosActivosSeo } from './taxonomia';

export interface SitemapImagen {
  readonly loc: string;
  readonly title?: string | undefined;
}

export interface SitemapEntrada {
  readonly loc: string;
  readonly lastmod?: string | undefined;
  readonly changefreq: 'daily' | 'weekly' | 'monthly';
  readonly priority: string;
  readonly images?: readonly SitemapImagen[] | undefined;
}

function aFechaISO(valor: Date | number | string | null | undefined): string | undefined {
  if (!valor) return undefined;
  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(fecha.getTime())) return undefined;
  return fecha.toISOString().slice(0, 10);
}

function aUrlAbsolutaImagen(imagenUrl: string, baseUrl: string): string {
  if (imagenUrl.startsWith('http://') || imagenUrl.startsWith('https://')) {
    return imagenUrl;
  }
  const base = resolveSiteUrl(baseUrl);
  const limpia = imagenUrl.startsWith('/') ? imagenUrl : `/${imagenUrl}`;
  return `${base}${limpia}`;
}

/**
 * Genera el contenido dinámico de `/robots.txt` diferenciando producción vs preview/staging.
 */
export function generarRobotsTxt(
  requestUrl: URL | string,
  appEnv?: string | null
): string {
  if (!esEntornoIndexable(requestUrl, appEnv)) {
    return [
      '# Entorno no productivo — rastreo deshabilitado',
      'User-agent: *',
      'Disallow: /',
      '',
    ].join('\n');
  }

  return [
    '# FlotaX — Políticas de Rastreo de Motores de Búsqueda (Producción)',
    'User-agent: *',
    'Allow: /',
    'Allow: /catalogo',
    'Allow: /alquiler/',
    'Allow: /sedes',
    'Allow: /c/',
    'Allow: /vehiculos/',
    'Allow: /para-patios',
    'Allow: /requisitos',
    'Allow: /preguntas-frecuentes',
    'Allow: /privacidad',
    'Allow: /terminos',
    'Allow: /llms.txt',
    'Allow: /api/multimedia/vehiculos/',
    '',
    '# Exclusión de portales protegidos, flujos transaccionales y utilidades internas',
    'Disallow: /admin/',
    'Disallow: /api/',
    'Disallow: /_actions/',
    'Disallow: /reservas/',
    'Disallow: /alquilar/',
    'Disallow: /perfil/',
    'Disallow: /configuracion/',
    'Disallow: /notificaciones/',
    'Disallow: /login',
    'Disallow: /registro',
    'Disallow: /home',
    'Disallow: /animacion',
    'Disallow: /offline',
    'Disallow: /404',
    'Disallow: /500',
    'Disallow: /error',
    '',
    `Sitemap: ${CANONICAL_SITE_URL}/sitemap.xml`,
    '',
  ].join('\n');
}

/**
 * Serializa un arreglo de entradas canónicas en un XML Sitemap válido con extensión de imágenes.
 */
export function generarSitemapXml(entradas: readonly SitemapEntrada[]): string {
  const cuerpo = entradas
    .map((u) => {
      const lineas = [
        '  <url>',
        `    <loc>${escaparXml(u.loc)}</loc>`,
      ];
      if (u.lastmod) {
        lineas.push(`    <lastmod>${escaparXml(u.lastmod)}</lastmod>`);
      }
      lineas.push(`    <changefreq>${u.changefreq}</changefreq>`);
      lineas.push(`    <priority>${u.priority}</priority>`);
      if (u.images && u.images.length > 0) {
        for (const img of u.images) {
          lineas.push('    <image:image>');
          lineas.push(`      <image:loc>${escaparXml(img.loc)}</image:loc>`);
          if (img.title) {
            lineas.push(`      <image:title>${escaparXml(img.title)}</image:title>`);
          }
          lineas.push('    </image:image>');
        }
      }
      lineas.push('  </url>');
      return lineas.join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    cuerpo,
    '</urlset>',
  ]
    .filter((line) => line !== '')
    .join('\n');
}

/**
 * Construye la lista completa y deduplicada de URLs canónicas indexables desde Cloudflare D1.
 */
export async function construirEntradasSitemapDesdeD1(
  db?: AppDb,
  siteUrl: string = CANONICAL_SITE_URL
): Promise<SitemapEntrada[]> {
  const base = resolveSiteUrl(siteUrl);
  const vistas = new Set<string>();
  const entradas: SitemapEntrada[] = [];

  const agregar = (entrada: SitemapEntrada) => {
    if (vistas.has(entrada.loc)) return;
    vistas.add(entrada.loc);
    entradas.push(entrada);
  };

  let localesActivos: LocalPublicoContexto[] = [];
  const fechasLocal = new Map<string, string>();
  let vehiculosActivos: VehiculoItem[] = [];
  const fechasVehiculo = new Map<string, string>();

  if (db) {
    try {
      const [localesRows, vehiculosRows] = await Promise.all([
        db
          .select()
          .from(localesAlquiler)
          .where(eq(localesAlquiler.activo, true)),
        db
          .select()
          .from(vehiculos)
          .where(
            and(
              eq(vehiculos.activo, true),
              ne(vehiculos.estado, 'FUERA_SERVICIO')
            )
          ),
      ]);

      localesActivos = localesRows.map((l) => {
        const iso = aFechaISO(l.actualizadoEn);
        if (iso) fechasLocal.set(l.id, iso);
        return {
          id: l.id,
          nombre: l.nombre,
          slug: l.slug,
          ciudad: l.ciudad ?? null,
          direccion: l.direccion ?? null,
          latitud: l.latitud ?? null,
          longitud: l.longitud ?? null,
          telefono: l.telefono ?? null,
        };
      });

      const localById = new Map(localesActivos.map((l) => [l.id, l]));
      vehiculosActivos = vehiculosRows.map((row) => {
        const iso = aFechaISO(row.actualizadoEn);
        if (iso) fechasVehiculo.set(row.id, iso);
        const item = mapD1ToVehiculoItem(row);
        if (item.localId) {
          const loc = localById.get(item.localId);
          if (loc) {
            item.localNombre = loc.nombre;
            item.localSlug = loc.slug;
            item.localCiudad = loc.ciudad;
          }
        }
        return item;
      });
    } catch {
      // Si D1 falla transitoriamente, continuar con URLs estructurales base
    }
  }

  let fechaMasRecienteFlota: string | undefined;
  for (const f of fechasVehiculo.values()) {
    if (!fechaMasRecienteFlota || f > fechaMasRecienteFlota) {
      fechaMasRecienteFlota = f;
    }
  }

  // 1. Rutas estructurales fijas
  agregar({
    loc: normalizarUrlCanonica('/', base),
    lastmod: fechaMasRecienteFlota,
    changefreq: 'daily',
    priority: '1.0',
  });
  agregar({
    loc: normalizarUrlCanonica('/catalogo', base),
    lastmod: fechaMasRecienteFlota,
    changefreq: 'daily',
    priority: '0.9',
  });
  agregar({
    loc: normalizarUrlCanonica('/sedes', base),
    lastmod: fechaMasRecienteFlota,
    changefreq: 'weekly',
    priority: '0.8',
  });
  agregar({
    loc: normalizarUrlCanonica('/para-patios', base),
    changefreq: 'monthly',
    priority: '0.7',
  });
  agregar({
    loc: normalizarUrlCanonica('/requisitos', base),
    changefreq: 'monthly',
    priority: '0.6',
  });
  agregar({
    loc: normalizarUrlCanonica('/preguntas-frecuentes', base),
    changefreq: 'monthly',
    priority: '0.6',
  });
  agregar({
    loc: normalizarUrlCanonica('/privacidad', base),
    changefreq: 'monthly',
    priority: '0.3',
  });
  agregar({
    loc: normalizarUrlCanonica('/terminos', base),
    changefreq: 'monthly',
    priority: '0.3',
  });

  // 2. Escaparates de locales activos (/c/[slug])
  for (const loc of localesActivos) {
    agregar({
      loc: normalizarUrlCanonica(`/c/${loc.slug}`, base),
      lastmod: fechasLocal.get(loc.id),
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  // 3. Landings programáticas con inventario real (anti-thin-content)
  const segmentos = calcularSegmentosActivosSeo(
    vehiculosActivos,
    localesActivos,
    fechasVehiculo
  );

  for (const cat of segmentos.categorias) {
    agregar({
      loc: normalizarUrlCanonica(`/alquiler/${cat.categoria.slug}`, base),
      lastmod: cat.lastmodISO,
      changefreq: 'daily',
      priority: '0.85',
    });
  }

  for (const ciudad of segmentos.ciudades) {
    agregar({
      loc: normalizarUrlCanonica(`/alquiler/${ciudad.slug}`, base),
      lastmod: ciudad.lastmodISO,
      changefreq: 'daily',
      priority: '0.85',
    });
  }

  for (const combo of segmentos.combinaciones) {
    agregar({
      loc: normalizarUrlCanonica(
        `/alquiler/${combo.categoria.slug}/${combo.ciudad.slug}`,
        base
      ),
      lastmod: combo.lastmodISO,
      changefreq: 'daily',
      priority: '0.8',
    });
  }

  // 4. Fichas individuales de vehículos con Image Sitemap
  for (const v of vehiculosActivos) {
    const imagenAbs = v.imagenUrl
      ? aUrlAbsolutaImagen(v.imagenUrl, base)
      : undefined;

    agregar({
      loc: normalizarUrlCanonica(`/vehiculos/${v.id}`, base),
      lastmod: fechasVehiculo.get(v.id),
      changefreq: 'daily',
      priority: '0.75',
      images: imagenAbs
        ? [
            {
              loc: imagenAbs,
              title: `${v.marca} ${v.modelo} ${v.anio} en alquiler`,
            },
          ]
        : undefined,
    });
  }

  return entradas;
}
