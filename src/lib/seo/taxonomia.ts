import type { CategoriaVehiculo, VehiculoItem } from '@/lib/flota/types';
import type { LocalPublicoContexto } from '@/lib/flota/locales-captacion';
import type { FaqSeoItem } from './faqs';
import { formatearDescripcionSeo, formatearTituloSeo } from './config';

export type SlugCategoriaSeo =
  | 'carros'
  | 'suvs'
  | 'motos'
  | 'patinetas'
  | 'electricos'
  | 'utilitarios';

export type FiltroCatalogoCategoriaSeo = CategoriaVehiculo | 'ELECTRICO';

export interface DefinicionCategoriaSeo {
  readonly slug: SlugCategoriaSeo;
  readonly nombreCorto: string;
  readonly tituloPlural: string;
  readonly categoriaFiltro: FiltroCatalogoCategoriaSeo;
  readonly descripcionBase: string;
  readonly requisitosLicencia: string;
  readonly edadMinima: number;
  readonly faqs: readonly FaqSeoItem[];
}

export const CATEGORIAS_SEO: readonly DefinicionCategoriaSeo[] = [
  {
    slug: 'carros',
    nombreCorto: 'Carros Sedán',
    tituloPlural: 'Alquiler de Carros',
    categoriaFiltro: 'SEDAN',
    descripcionBase:
      'Sedanes urbanos y ejecutivos con aire acondicionado, SOAT vigente y entrega ágil en patio o a domicilio.',
    requisitosLicencia:
      'Licencia de conducción categoría B1 o C1 vigente y documento de identidad o pasaporte.',
    edadMinima: 21,
    faqs: [
      {
        question: '¿Qué licencia necesito para alquilar un carro sedán?',
        answer:
          'Necesitas licencia categoría B1 (particular) o C1 vigente, además de cédula o pasaporte original.',
        category: 'reservas',
      },
      {
        question: '¿Cuál es el depósito de garantía para un automóvil?',
        answer:
          'El depósito depende del modelo seleccionado y se muestra de forma transparente antes de confirmar la reserva.',
        category: 'pagos',
      },
    ],
  },
  {
    slug: 'suvs',
    nombreCorto: 'Camionetas SUV',
    tituloPlural: 'Alquiler de SUVs',
    categoriaFiltro: 'SUV',
    descripcionBase:
      'Camionetas SUV familiares y todo camino con amplio espacio, transmisión automática o mecánica y peritaje fotográfico certificado.',
    requisitosLicencia:
      'Licencia de conducción B1 o C1 vigente, documento oficial de identidad y mayor de 21 años.',
    edadMinima: 21,
    faqs: [
      {
        question: '¿Las SUVs permiten viajes interurbanos fuera de la ciudad?',
        answer:
          'Sí, puedes consultar los límites de kilometraje diario de la sede directamente en la ficha y durante el flujo de reserva.',
        category: 'entrega',
      },
      {
        question: '¿Cuántos pasajeros caben en las camionetas SUV?',
        answer:
          'Nuestras SUVs cuentan con capacidad de 5 a 7 pasajeros según la referencia seleccionada en el catálogo.',
        category: 'reservas',
      },
    ],
  },
  {
    slug: 'motos',
    nombreCorto: 'Motos',
    tituloPlural: 'Alquiler de Motos',
    categoriaFiltro: 'MOTO',
    descripcionBase:
      'Motocicletas urbanas y de medio cilindraje revisadas mecánicamente, con SOAT vigente y entrega rápida sin trámites largos.',
    requisitosLicencia:
      'Licencia de conducción categoría A1 (hasta 125 cc) o A2 (más de 125 cc) vigente y documento de identidad.',
    edadMinima: 18,
    faqs: [
      {
        question: '¿Qué categoría de licencia exige alquilar una moto?',
        answer:
          'Se requiere licencia A1 para motocicletas hasta 125 cc o A2 para cilindrajes superiores, vigente al momento de la entrega.',
        category: 'reservas',
      },
      {
        question: '¿El alquiler de moto incluye casco y revisión previa?',
        answer:
          'Cada entrega incluye checklist pericial fotográfico de llantas, frenos, luces, kit de arrastre y accesorios disponibles en patio.',
        category: 'peritaje',
      },
    ],
  },
  {
    slug: 'patinetas',
    nombreCorto: 'Patinetas Eléctricas',
    tituloPlural: 'Alquiler de Patinetas Eléctricas',
    categoriaFiltro: 'PATINETA',
    descripcionBase:
      'Patinetas y scooters 100% eléctricos para movilidad ágil de última milla en ciudad, sin pico y placa ni consumo de gasolina.',
    requisitosLicencia:
      'Documento de identidad vigente, mayoría de edad (18+) y cumplimiento de las normas locales de movilidad.',
    edadMinima: 18,
    faqs: [
      {
        question: '¿Necesito licencia de conducción para alquilar una patineta eléctrica?',
        answer:
          'Para patinetas eléctricas de movilidad urbana se valida tu documento de identidad y el acta de inspección previa conforme a la normativa local.',
        category: 'reservas',
      },
      {
        question: '¿Cómo se entrega la batería de la patineta eléctrica?',
        answer:
          'Todas las unidades se entregan verificadas con el porcentaje de batería documentado en el acta digital de salida.',
        category: 'peritaje',
      },
    ],
  },
  {
    slug: 'electricos',
    nombreCorto: 'Vehículos Eléctricos e Híbridos',
    tituloPlural: 'Alquiler de Carros Eléctricos',
    categoriaFiltro: 'ELECTRICO',
    descripcionBase:
      'Flota eléctrica e híbrida exenta de pico y placa en muchas ciudades, con autonomía verificada y entrega digital inmediata.',
    requisitosLicencia:
      'Licencia de conducción vigente según el tipo de unidad (B1 para autos/SUVs) y documento de identidad.',
    edadMinima: 21,
    faqs: [
      {
        question: '¿Los vehículos eléctricos tienen pico y placa en Colombia?',
        answer:
          'Los vehículos 100% eléctricos suelen estar exentos de restricción de pico y placa en ciudades principales como Medellín y Bogotá, sujeto a normativa municipal vigente.',
        category: 'entrega',
      },
      {
        question: '¿Cómo verifico la autonomía y carga al recibir el vehículo?',
        answer:
          'El nivel de batería (%) y el odómetro quedan registrados fotográficamente en el acta pericial de entrega.',
        category: 'peritaje',
      },
    ],
  },
  {
    slug: 'utilitarios',
    nombreCorto: 'Utilitarios y Carga',
    tituloPlural: 'Alquiler de Utilitarios',
    categoriaFiltro: 'UTILITARIO',
    descripcionBase:
      'Vehículos utilitarios para logística urbana, trabajo comercial o traslado de carga liviana con tarifas claras por día.',
    requisitosLicencia:
      'Licencia categoría B1 o C1 vigente según el vehículo y documento de identidad o NIT del responsable.',
    edadMinima: 21,
    faqs: [
      {
        question: '¿Puedo alquilar un utilitario por varios días para operación comercial?',
        answer:
          'Sí. Puedes seleccionar tu rango de fechas en el calendario de disponibilidad y gestionar prórrogas con el patio.',
        category: 'reservas',
      },
    ],
  },
] as const;

/**
 * Normaliza el nombre de una ciudad a un slug URL limpio (ej. "Medellín" -> "medellin").
 */
export function normalizarSlugCiudad(ciudad: string): string {
  return ciudad
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function obtenerCategoriaSeoPorSlug(
  slug: string
): DefinicionCategoriaSeo | null {
  const normalizado = slug.trim().toLowerCase();
  return CATEGORIAS_SEO.find((c) => c.slug === normalizado) ?? null;
}

export function obtenerCategoriaSeoPorVehiculo(
  categoria: CategoriaVehiculo,
  combustible?: string
): DefinicionCategoriaSeo {
  const comb = (combustible ?? '').trim().toLowerCase();
  if (categoria === 'PATINETA') {
    return CATEGORIAS_SEO[3]!;
  }
  if (categoria === 'MOTO') {
    return CATEGORIAS_SEO[2]!;
  }
  if (categoria === 'SUV') {
    return CATEGORIAS_SEO[1]!;
  }
  if (categoria === 'UTILITARIO') {
    return CATEGORIAS_SEO[5]!;
  }
  if (comb === 'eléctrico' || comb === 'electrico' || comb === 'híbrido' || comb === 'hibrido') {
    return CATEGORIAS_SEO[4]!;
  }
  return CATEGORIAS_SEO[0]!;
}

export function coincideVehiculoConCategoriaSeo(
  vehiculo: Pick<VehiculoItem, 'categoria' | 'combustible' | 'categoriaEtiqueta'>,
  slugCategoria: SlugCategoriaSeo
): boolean {
  const cat = (vehiculo.categoria || '').trim().toUpperCase();
  const comb = (vehiculo.combustible || '').trim().toLowerCase();
  const etiq = (vehiculo.categoriaEtiqueta || '').trim().toLowerCase();

  switch (slugCategoria) {
    case 'carros':
      return cat === 'SEDAN';
    case 'suvs':
      return cat === 'SUV';
    case 'motos':
      return cat === 'MOTO';
    case 'patinetas':
      return cat === 'PATINETA';
    case 'utilitarios':
      return cat === 'UTILITARIO';
    case 'electricos':
      return (
        comb === 'eléctrico' ||
        comb === 'electrico' ||
        comb === 'híbrido' ||
        comb === 'hibrido' ||
        etiq.includes('eléctr') ||
        etiq.includes('electr')
      );
  }
}

export interface CiudadActivaSeo {
  readonly slug: string;
  readonly nombre: string;
  readonly locales: LocalPublicoContexto[];
  readonly totalVehiculos: number;
  readonly minPrecioDia: number | null;
  readonly maxPrecioDia: number | null;
  readonly lastmodISO?: string | undefined;
}

export interface CombinacionCategoriaCiudadSeo {
  readonly categoria: DefinicionCategoriaSeo;
  readonly ciudad: CiudadActivaSeo;
  readonly totalVehiculos: number;
  readonly minPrecioDia: number;
  readonly maxPrecioDia: number;
  readonly lastmodISO?: string | undefined;
}

export interface CategoriaActivaSeo {
  readonly categoria: DefinicionCategoriaSeo;
  readonly totalVehiculos: number;
  readonly minPrecioDia: number;
  readonly maxPrecioDia: number;
  readonly lastmodISO?: string | undefined;
}

export interface SegmentosActivosSeo {
  readonly ciudades: CiudadActivaSeo[];
  readonly categorias: CategoriaActivaSeo[];
  readonly combinaciones: CombinacionCategoriaCiudadSeo[];
}

/**
 * Calcula únicamente las ciudades, categorías y combinaciones (categoría + ciudad)
 * que cuentan con inventario real en la base de datos (guardia anti-thin-content).
 */
export function calcularSegmentosActivosSeo(
  vehiculos: readonly VehiculoItem[],
  locales: readonly LocalPublicoContexto[],
  fechasVehiculo?: ReadonlyMap<string, string>
): SegmentosActivosSeo {
  const vehiculosVisibles = vehiculos.filter(
    (v) => v.estado !== 'FUERA_SERVICIO'
  );
  const localesPorId = new Map<string, LocalPublicoContexto>();
  for (const loc of locales) {
    localesPorId.set(loc.id, loc);
  }

  const mapaCiudades = new Map<
    string,
    {
      nombre: string;
      locales: Map<string, LocalPublicoContexto>;
      vehiculos: VehiculoItem[];
    }
  >();

  for (const loc of locales) {
    const nombreCiudad = loc.ciudad?.trim();
    if (!nombreCiudad) continue;
    const slugCiudad = normalizarSlugCiudad(nombreCiudad);
    if (!slugCiudad) continue;
    const actual = mapaCiudades.get(slugCiudad);
    if (actual) {
      actual.locales.set(loc.id, loc);
    } else {
      mapaCiudades.set(slugCiudad, {
        nombre: nombreCiudad,
        locales: new Map([[loc.id, loc]]),
        vehiculos: [],
      });
    }
  }

  for (const v of vehiculosVisibles) {
    const loc = v.localId ? localesPorId.get(v.localId) : undefined;
    const nombreCiudad = (loc?.ciudad ?? v.localCiudad ?? '').trim();
    if (!nombreCiudad) continue;
    const slugCiudad = normalizarSlugCiudad(nombreCiudad);
    if (!slugCiudad) continue;
    const entrada = mapaCiudades.get(slugCiudad);
    if (entrada) {
      entrada.vehiculos.push(v);
    } else if (loc) {
      mapaCiudades.set(slugCiudad, {
        nombre: nombreCiudad,
        locales: new Map([[loc.id, loc]]),
        vehiculos: [v],
      });
    }
  }

  const calcularStats = (lista: readonly VehiculoItem[]) => {
    if (lista.length === 0) {
      return { minPrecio: null, maxPrecio: null, lastmodISO: undefined };
    }
    let minPrecio = Number.MAX_SAFE_INTEGER;
    let maxPrecio = 0;
    let maxFecha = '';
    for (const v of lista) {
      if (v.precioDia < minPrecio) minPrecio = v.precioDia;
      if (v.precioDia > maxPrecio) maxPrecio = v.precioDia;
      const fecha = fechasVehiculo?.get(v.id);
      if (fecha && fecha > maxFecha) maxFecha = fecha;
    }
    return {
      minPrecio: minPrecio === Number.MAX_SAFE_INTEGER ? null : minPrecio,
      maxPrecio: maxPrecio > 0 ? maxPrecio : null,
      lastmodISO: maxFecha || undefined,
    };
  };

  const ciudades: CiudadActivaSeo[] = [];
  for (const [slug, data] of mapaCiudades.entries()) {
    if (data.vehiculos.length === 0) continue;
    const stats = calcularStats(data.vehiculos);
    ciudades.push({
      slug,
      nombre: data.nombre,
      locales: Array.from(data.locales.values()),
      totalVehiculos: data.vehiculos.length,
      minPrecioDia: stats.minPrecio,
      maxPrecioDia: stats.maxPrecio,
      lastmodISO: stats.lastmodISO,
    });
  }
  ciudades.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const categorias: CategoriaActivaSeo[] = [];
  for (const cat of CATEGORIAS_SEO) {
    const filtrados = vehiculosVisibles.filter((v) =>
      coincideVehiculoConCategoriaSeo(v, cat.slug)
    );
    if (filtrados.length === 0) continue;
    const stats = calcularStats(filtrados);
    if (stats.minPrecio === null || stats.maxPrecio === null) continue;
    categorias.push({
      categoria: cat,
      totalVehiculos: filtrados.length,
      minPrecioDia: stats.minPrecio,
      maxPrecioDia: stats.maxPrecio,
      lastmodISO: stats.lastmodISO,
    });
  }

  const combinaciones: CombinacionCategoriaCiudadSeo[] = [];
  for (const ciudad of ciudades) {
    const dataCiudad = mapaCiudades.get(ciudad.slug);
    if (!dataCiudad) continue;
    for (const cat of CATEGORIAS_SEO) {
      const filtrados = dataCiudad.vehiculos.filter((v) =>
        coincideVehiculoConCategoriaSeo(v, cat.slug)
      );
      if (filtrados.length === 0) continue;
      const stats = calcularStats(filtrados);
      if (stats.minPrecio === null || stats.maxPrecio === null) continue;
      combinaciones.push({
        categoria: cat,
        ciudad,
        totalVehiculos: filtrados.length,
        minPrecioDia: stats.minPrecio,
        maxPrecioDia: stats.maxPrecio,
        lastmodISO: stats.lastmodISO,
      });
    }
  }

  return { ciudades, categorias, combinaciones };
}

export interface ResumenEditorialSegmento {
  readonly h1: string;
  readonly title: string;
  readonly description: string;
  readonly subtitulo: string;
}

export function construirResumenEditorialSegmento(params: {
  categoria?: DefinicionCategoriaSeo | null;
  ciudadNombre?: string | null;
  totalVehiculos: number;
  minPrecioDia: number | null;
  totalLocales: number;
}): ResumenEditorialSegmento {
  const { categoria, ciudadNombre, totalVehiculos, minPrecioDia, totalLocales } =
    params;

  const precioTexto =
    minPrecioDia !== null
      ? `desde $${minPrecioDia.toLocaleString('es-CO')}/día`
      : 'con tarifas transparentes por día';

  if (categoria && ciudadNombre) {
    const h1 = `${categoria.tituloPlural} en ${ciudadNombre}`;
    const title = formatearTituloSeo(`${h1} | FlotaX`);
    const description = formatearDescripcionSeo(
      `${categoria.tituloPlural} en ${ciudadNombre} ${precioTexto}. ${totalVehiculos} ${totalVehiculos === 1 ? 'unidad verificada' : 'unidades verificadas'} en ${totalLocales} ${totalLocales === 1 ? 'patio' : 'patios'} con entrega digital en minutos.`
    );
    const subtitulo = `${categoria.descripcionBase} Actualmente tienes ${totalVehiculos} ${totalVehiculos === 1 ? 'unidad disponible o reservable' : 'unidades disponibles'} en ${ciudadNombre} ${precioTexto}.`;
    return { h1, title, description, subtitulo };
  }

  if (categoria) {
    const h1 = `${categoria.tituloPlural} en Colombia`;
    const title = formatearTituloSeo(`${categoria.tituloPlural} | FlotaX`);
    const description = formatearDescripcionSeo(
      `${categoria.tituloPlural} ${precioTexto}. ${categoria.descripcionBase} Reserva en línea con acta pericial digital.`
    );
    const subtitulo = `${categoria.descripcionBase} ${totalVehiculos} ${totalVehiculos === 1 ? 'unidad activa' : 'unidades activas'} en la red FlotaX ${precioTexto}.`;
    return { h1, title, description, subtitulo };
  }

  const ciudad = ciudadNombre ?? 'Colombia';
  const h1 = `Alquiler de Vehículos en ${ciudad}`;
  const title = formatearTituloSeo(`Alquiler de Carros y Motos en ${ciudad}`);
  const description = formatearDescripcionSeo(
    `Alquila carros, SUVs, motos y patinetas en ${ciudad} ${precioTexto}. ${totalLocales} ${totalLocales === 1 ? 'patio verificado' : 'patios verificados'} con entrega rápida y peritaje R2.`
  );
  const subtitulo = `Explora ${totalVehiculos} ${totalVehiculos === 1 ? 'vehículo verificado' : 'vehículos verificados'} en ${totalLocales} ${totalLocales === 1 ? 'sede de' : 'sedes de'} ${ciudad} ${precioTexto}.`;

  return { h1, title, description, subtitulo };
}

export interface ResolucionRutaProgramatica {
  readonly rutaValida: boolean;
  readonly rutaCanonica: string;
  readonly categoriaActual: DefinicionCategoriaSeo | null;
  readonly ciudadActual: CiudadActivaSeo | null;
  readonly vehiculosFiltrados: VehiculoItem[];
  readonly segmentosActivos: SegmentosActivosSeo;
  readonly minPrecioDia: number | null;
  readonly maxPrecioDia: number | null;
  readonly tieneInventario: boolean;
  readonly resumen: ResumenEditorialSegmento;
}

/**
 * Resuelve en servidor los segmentos, inventario filtrado y metadatos editoriales
 * para las rutas programáticas `/alquiler/[categoria]`, `/alquiler/[ciudad]` y `/alquiler/[categoria]/[ciudad]`.
 */
export function resolverRutaProgramaticaAlquiler(params: {
  rawRuta: string;
  todosVehiculos: readonly VehiculoItem[];
  localesActivos: readonly LocalPublicoContexto[];
}): ResolucionRutaProgramatica {
  const segmentosUrl = params.rawRuta
    .split('/')
    .filter(Boolean)
    .map((s) => s.trim().toLowerCase());
  const segmentosActivos = calcularSegmentosActivosSeo(
    params.todosVehiculos,
    params.localesActivos
  );

  const primera = segmentosUrl[0] ?? '';
  const segunda = segmentosUrl[1] ?? '';
  const catSolicitada = obtenerCategoriaSeoPorSlug(primera);
  const ciudadPorPrimera =
    segmentosActivos.ciudades.find((c) => c.slug === primera) ?? null;
  const ciudadPorSegunda = segunda
    ? (segmentosActivos.ciudades.find((c) => c.slug === segunda) ?? null)
    : null;

  const rutaValida =
    (segmentosUrl.length === 1 && Boolean(catSolicitada || ciudadPorPrimera)) ||
    (segmentosUrl.length === 2 && Boolean(catSolicitada && ciudadPorSegunda));

  const categoriaActual = catSolicitada;
  const ciudadActual =
    segmentosUrl.length === 2 ? ciudadPorSegunda : ciudadPorPrimera;
  const localesPorId = new Map(params.localesActivos.map((l) => [l.id, l]));

  const vehiculosFiltrados = rutaValida
    ? params.todosVehiculos.filter((v) => {
        if (v.estado === 'FUERA_SERVICIO') return false;
        if (
          categoriaActual &&
          !coincideVehiculoConCategoriaSeo(v, categoriaActual.slug)
        ) {
          return false;
        }
        if (ciudadActual) {
          const loc = v.localId ? localesPorId.get(v.localId) : undefined;
          const ciudadVeh = normalizarSlugCiudad(
            loc?.ciudad ?? v.localCiudad ?? ''
          );
          if (ciudadVeh !== ciudadActual.slug) return false;
        }
        return true;
      })
    : [];

  const precios = vehiculosFiltrados.map((v) => v.precioDia);
  const minPrecioDia = precios.length > 0 ? Math.min(...precios) : null;
  const maxPrecioDia = precios.length > 0 ? Math.max(...precios) : null;

  const resumen = construirResumenEditorialSegmento({
    categoria: categoriaActual,
    ciudadNombre: ciudadActual?.nombre ?? null,
    totalVehiculos: vehiculosFiltrados.length,
    minPrecioDia,
    totalLocales: ciudadActual
      ? ciudadActual.locales.length
      : params.localesActivos.length,
  });

  return {
    rutaValida,
    rutaCanonica: `/alquiler/${segmentosUrl.join('/')}`,
    categoriaActual,
    ciudadActual,
    vehiculosFiltrados,
    segmentosActivos,
    minPrecioDia,
    maxPrecioDia,
    tieneInventario: rutaValida && vehiculosFiltrados.length > 0,
    resumen,
  };
}
