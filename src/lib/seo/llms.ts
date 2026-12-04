import type { AppDb } from '@/lib/db';
import { localesAlquiler, vehiculos } from '@/db/schema';
import type { LocalPublicoContexto } from '@/lib/flota/locales-captacion';
import { mapD1ToVehiculoItem } from '@/lib/flota/repositorio';
import type { VehiculoItem } from '@/lib/flota/types';
import { and, eq, ne } from 'drizzle-orm';
import {
  CANONICAL_BUSINESS_ADDRESS,
  CANONICAL_BUSINESS_PHONE,
  CANONICAL_SITE_URL,
  normalizarUrlCanonica,
  resolveSiteUrl,
} from './config';
import {
  calcularSegmentosActivosSeo,
  type CategoriaActivaSeo,
  type CiudadActivaSeo,
} from './taxonomia';

export interface ParametrosLlmsTxt {
  readonly siteUrl: string;
  readonly categorias: readonly CategoriaActivaSeo[];
  readonly ciudades: readonly CiudadActivaSeo[];
  readonly locales: readonly LocalPublicoContexto[];
  readonly totalVehiculos: number;
}

function formatCop(val: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(val);
}

/**
 * Genera el archivo `/llms.txt` conforme a la especificación llmstxt.org
 * para indexación semántica en motores generativos (GEO / AI Search).
 */
export function generarLlmsTxt(params: ParametrosLlmsTxt): string {
  const base = resolveSiteUrl(params.siteUrl || CANONICAL_SITE_URL);
  const url = (path: string) => normalizarUrlCanonica(path, base);

  const lineas: string[] = [
    '# FlotaX',
    '',
    '> Plataforma móvil de alquiler y gestión operativa de flotas de vehículos en Colombia (carros sedán, camionetas SUV, motocicletas, vehículos eléctricos, patinetas y utilitarios). Reserva en línea con tarifas transparentes en COP, entrega en 3 minutos en patio o a domicilio y peritaje fotográfico digital.',
    '',
    `- Cobertura activa: ${params.ciudades.length > 0 ? params.ciudades.map((c) => c.nombre).join(', ') : 'Medellín, Colombia'}`,
    `- Unidades activas verificadas en catálogo: ${params.totalVehiculos}`,
    '',
    '## Páginas Principales',
    '',
    `- [Inicio — Alquiler de Carros, SUVs y Motos en Colombia](${url('/')})`,
    `- [Catálogo Completo de Vehículos](${url('/catalogo')})`,
    `- [Directorio de Sedes y Patios Verificados](${url('/sedes')})`,
    `- [Software para Rentadoras y Patios (B2B)](${url('/para-patios')})`,
    `- [Requisitos para Alquilar un Vehículo](${url('/requisitos')})`,
    `- [Preguntas Frecuentes](${url('/preguntas-frecuentes')})`,
    `- [Aviso de Privacidad y Ley 1581](${url('/privacidad')})`,
    `- [Términos de Servicio](${url('/terminos')})`,
    `- [Mapa del Sitio XML](${url('/sitemap.xml')})`,
    '',
  ];

  if (params.categorias.length > 0) {
    lineas.push('## Categorías de Alquiler Activas', '');
    for (const cat of params.categorias) {
      lineas.push(
        `- [${cat.categoria.tituloPlural}](${url(`/alquiler/${cat.categoria.slug}`)}): ${cat.totalVehiculos} ${cat.totalVehiculos === 1 ? 'unidad' : 'unidades'} desde ${formatCop(cat.minPrecioDia)}/día.`
      );
    }
    lineas.push('');
  }

  if (params.ciudades.length > 0) {
    lineas.push('## Ciudades Activas', '');
    for (const ciudad of params.ciudades) {
      const desde =
        ciudad.minPrecioDia !== null
          ? ` · desde ${formatCop(ciudad.minPrecioDia)}/día`
          : '';
      lineas.push(
        `- [Alquiler de Vehículos en ${ciudad.nombre}](${url(`/alquiler/${ciudad.slug}`)}): ${ciudad.totalVehiculos} ${ciudad.totalVehiculos === 1 ? 'unidad' : 'unidades'} en ${ciudad.locales.length} ${ciudad.locales.length === 1 ? 'patio' : 'patios'}${desde}.`
      );
    }
    lineas.push('');
  }

  if (params.locales.length > 0) {
    lineas.push('## Patios y Sedes Verificadas', '');
    for (const loc of params.locales.slice(0, 15)) {
      const ciudad = loc.ciudad ? ` (${loc.ciudad})` : '';
      const direccion = loc.direccion ? ` — ${loc.direccion}` : '';
      lineas.push(
        `- [${loc.nombre}${ciudad}](${url(`/c/${loc.slug}`)})${direccion}`
      );
    }
    lineas.push('');
  }

  lineas.push(
    '## Contacto y Sede Principal',
    '',
    `- Dirección: ${CANONICAL_BUSINESS_ADDRESS}`,
    `- Teléfono de atención: ${CANONICAL_BUSINESS_PHONE}`,
    ''
  );

  return lineas.join('\n');
}

/**
 * Construye el contenido dinámico de `/llms.txt` consultando sedes y flota viva en Cloudflare D1.
 */
export async function construirLlmsTxtDesdeD1(
  db?: AppDb,
  siteUrl: string = CANONICAL_SITE_URL
): Promise<string> {
  let localesActivos: LocalPublicoContexto[] = [];
  let vehiculosActivos: VehiculoItem[] = [];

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

      localesActivos = localesRows.map((l) => ({
        id: l.id,
        nombre: l.nombre,
        slug: l.slug,
        ciudad: l.ciudad ?? null,
        direccion: l.direccion ?? null,
        latitud: l.latitud ?? null,
        longitud: l.longitud ?? null,
        telefono: l.telefono ?? null,
      }));

      const localById = new Map(localesActivos.map((l) => [l.id, l]));
      vehiculosActivos = vehiculosRows.map((row) => {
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
      // Fallback limpio con rutas estructurales si D1 falla transitoriamente
    }
  }

  const segmentos = calcularSegmentosActivosSeo(vehiculosActivos, localesActivos);

  return generarLlmsTxt({
    siteUrl,
    categorias: segmentos.categorias,
    ciudades: segmentos.ciudades,
    locales: localesActivos,
    totalVehiculos: vehiculosActivos.length,
  });
}
