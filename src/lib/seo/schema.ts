import type { VehiculoItem } from '@/lib/flota/types';
import type { LocalPublicoContexto } from '@/lib/flota/locales-captacion';
import type { PoliticaLocalSelect } from '@/db/schema';
import type { ResumenCalificacionSeo } from './ratings';
import type { FaqSeoItem } from './faqs';
import {
  CANONICAL_BUSINESS_CITY,
  CANONICAL_BUSINESS_PHONE,
  CANONICAL_BUSINESS_REGION,
  CANONICAL_BUSINESS_STREET,
  CANONICAL_SITE_URL,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_OG_IMAGE_WIDTH,
  normalizarUrlCanonica,
  resolveSiteUrl,
} from './config';

export type JsonLdNode = Record<string, unknown>;

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface CollectionItemEntry {
  name: string;
  url: string;
  image?: string | undefined;
}

function aUrlAbsoluta(urlOrPath: string, siteUrl: string): string {
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
    return urlOrPath;
  }
  const base = resolveSiteUrl(siteUrl);
  const limpia = urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`;
  return `${base}${limpia}`;
}

function sumarDiasISO(fechaBaseISO: string | undefined, dias: number): string {
  const base = fechaBaseISO ? new Date(`${fechaBaseISO}T00:00:00Z`) : new Date();
  const valido = Number.isNaN(base.getTime()) ? new Date() : base;
  valido.setUTCDate(valido.getUTCDate() + dias);
  return valido.toISOString().slice(0, 10);
}

/**
 * Envuelve uno o más nodos Schema.org en un único documento `@graph` válido sin `@context` duplicados.
 */
export function composeSchemaGraph(nodes: readonly JsonLdNode[]): JsonLdNode {
  const limpios = nodes.map((node) => {
    const copia: JsonLdNode = {};
    for (const [key, value] of Object.entries(node)) {
      if (key !== '@context' && value !== undefined) {
        copia[key] = value;
      }
    }
    return copia;
  });

  return {
    '@context': 'https://schema.org',
    '@graph': limpios,
  };
}

/**
 * Esquema `Organization` canónico de FlotaX.
 */
export function buildOrganizationSchema(siteUrl: string = CANONICAL_SITE_URL): JsonLdNode {
  const base = resolveSiteUrl(siteUrl);
  return {
    '@type': 'Organization',
    '@id': `${base}/#organization`,
    name: 'FlotaX',
    alternateName: 'FlotaX Movilidad',
    url: `${base}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${base}/icons/icon-512.png`,
      width: 512,
      height: 512,
    },
    image: {
      '@type': 'ImageObject',
      url: `${base}${DEFAULT_OG_IMAGE_PATH}`,
      width: DEFAULT_OG_IMAGE_WIDTH,
      height: DEFAULT_OG_IMAGE_HEIGHT,
    },
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      availableLanguage: ['Spanish'],
      areaServed: 'CO',
    },
  };
}

/**
 * Esquema `WebSite` con `SearchAction` válido apuntando a `/catalogo?q=`.
 */
export function buildWebSiteSchema(siteUrl: string = CANONICAL_SITE_URL): JsonLdNode {
  const base = resolveSiteUrl(siteUrl);
  return {
    '@type': 'WebSite',
    '@id': `${base}/#website`,
    name: 'FlotaX',
    url: `${base}/`,
    inLanguage: 'es-CO',
    publisher: {
      '@id': `${base}/#organization`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${base}/catalogo?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export interface OpcionesAutoRentalSchema {
  local?: LocalPublicoContexto | null | undefined;
  politica?: PoliticaLocalSelect | null | undefined;
  calificacion?: ResumenCalificacionSeo | null | undefined;
}

/**
 * Genera `AutoRental` global (para landing) o específico por sede/patio (para `/c/[slug]`).
 */
export function buildAutoRentalSchema(
  siteUrl: string = CANONICAL_SITE_URL,
  opciones?: OpcionesAutoRentalSchema
): JsonLdNode {
  const base = resolveSiteUrl(siteUrl);
  const local = opciones?.local;
  const politica = opciones?.politica;
  const calificacion = opciones?.calificacion;

  if (!local) {
    return {
      '@type': 'AutoRental',
      '@id': `${base}/#autorental`,
      name: 'FlotaX',
      url: `${base}/`,
      logo: `${base}/icons/icon-512.png`,
      image: `${base}${DEFAULT_OG_IMAGE_PATH}`,
      description:
        'Plataforma móvil de alquiler y gestión operativa de flotas de vehículos en Colombia. Entrega en patio o a domicilio con peritaje fotográfico digital.',
      currenciesAccepted: 'COP',
      paymentAccepted: 'Tarjeta de Crédito, Débito, PSE, Nequi, Transferencia',
      priceRange: '$$',
      areaServed: {
        '@type': 'Country',
        name: 'Colombia',
      },
      telephone: CANONICAL_BUSINESS_PHONE,
      address: {
        '@type': 'PostalAddress',
        streetAddress: CANONICAL_BUSINESS_STREET,
        addressLocality: CANONICAL_BUSINESS_CITY,
        addressRegion: CANONICAL_BUSINESS_REGION,
        addressCountry: 'CO',
      },
      parentOrganization: {
        '@id': `${base}/#organization`,
      },
    };
  }

  const localUrl = normalizarUrlCanonica(`/c/${local.slug}`, base);
  const schema: JsonLdNode = {
    '@type': 'AutoRental',
    '@id': `${localUrl}#autorental`,
    name: local.nombre,
    url: localUrl,
    image: `${base}${DEFAULT_OG_IMAGE_PATH}`,
    currenciesAccepted: 'COP',
    paymentAccepted: 'Tarjeta de Crédito, Débito, PSE, Nequi, Efectivo',
    priceRange: '$$',
    parentOrganization: {
      '@id': `${base}/#organization`,
    },
  };

  if (local.telefono) {
    schema.telephone = local.telefono;
  }

  schema.address = {
    '@type': 'PostalAddress',
    ...(local.direccion ? { streetAddress: local.direccion } : {}),
    addressLocality: local.ciudad ?? 'Colombia',
    addressCountry: 'CO',
  };

  if (typeof local.latitud === 'number' && typeof local.longitud === 'number') {
    schema.geo = {
      '@type': 'GeoCoordinates',
      latitude: local.latitud,
      longitude: local.longitud,
    };

    if (politica?.domicilioHabilitado && politica.radioCoberturaKm > 0) {
      schema.areaServed = {
        '@type': 'GeoCircle',
        geoMidpoint: {
          '@type': 'GeoCoordinates',
          latitude: local.latitud,
          longitude: local.longitud,
        },
        geoRadius: Math.round(politica.radioCoberturaKm * 1000),
      };
    }
  }

  if (politica?.horaApertura && politica?.horaCierre) {
    schema.openingHoursSpecification = [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
          'Sunday',
        ],
        opens: politica.horaApertura,
        closes: politica.horaCierre,
      },
    ];
  }

  if (calificacion && calificacion.reviewCount > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: calificacion.ratingValue,
      reviewCount: calificacion.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}

export interface OpcionesVehicleProductSchema {
  local?: LocalPublicoContexto | null | undefined;
  calificacion?: ResumenCalificacionSeo | null | undefined;
  fechaBaseISO?: string | undefined;
}

/**
 * Genera el esquema JSON-LD para una unidad individual sin ratings fabricados ni propiedades inválidas.
 */
export function buildVehicleProductSchema(
  vehiculo: VehiculoItem,
  siteUrl: string = CANONICAL_SITE_URL,
  opciones?: OpcionesVehicleProductSchema
): JsonLdNode {
  const base = resolveSiteUrl(siteUrl);
  const vehiculoUrl = normalizarUrlCanonica(`/vehiculos/${vehiculo.id}`, base);
  const local = opciones?.local;

  const imagenesSet = new Set<string>();
  if (vehiculo.imagenUrl) {
    imagenesSet.add(aUrlAbsoluta(vehiculo.imagenUrl, base));
  }
  if (vehiculo.galeria && vehiculo.galeria.length > 0) {
    for (const foto of vehiculo.galeria) {
      if (foto.url) {
        imagenesSet.add(aUrlAbsoluta(foto.url, base));
      }
    }
  }
  const imagenes = Array.from(imagenesSet);
  if (imagenes.length === 0) {
    imagenes.push(`${base}${DEFAULT_OG_IMAGE_PATH}`);
  }

  const esPatineta = vehiculo.categoria === 'PATINETA';
  const esMoto = vehiculo.categoria === 'MOTO';
  const typeValue: string | string[] = esPatineta
    ? 'Product'
    : esMoto
      ? ['Motorcycle', 'Product']
      : ['Car', 'Product'];

  const inStock = vehiculo.estado === 'DISPONIBLE';
  const sellerUrl = local?.slug
    ? normalizarUrlCanonica(`/c/${local.slug}`, base)
    : `${base}/`;

  const schema: JsonLdNode = {
    '@type': typeValue,
    '@id': `${vehiculoUrl}#item`,
    name: `${vehiculo.marca} ${vehiculo.modelo} (${vehiculo.anio})`,
    description: vehiculo.descripcion,
    category: vehiculo.categoriaEtiqueta,
    sku: vehiculo.id,
    image: imagenes,
    brand: {
      '@type': 'Brand',
      name: vehiculo.marca,
    },
    model: vehiculo.modelo,
    offers: {
      '@type': 'Offer',
      price: vehiculo.precioDia,
      priceCurrency: 'COP',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: vehiculo.precioDia,
        priceCurrency: 'COP',
        unitCode: 'DAY',
        unitText: 'día',
      },
      availability: inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      url: vehiculoUrl,
      priceValidUntil: sumarDiasISO(opciones?.fechaBaseISO, 90),
      itemCondition: 'https://schema.org/UsedCondition',
      seller: {
        '@type': 'AutoRental',
        name: local?.nombre ?? vehiculo.localNombre ?? 'FlotaX',
        url: sellerUrl,
        ...(local?.telefono ? { telephone: local.telefono } : {}),
      },
    },
  };

  if (esPatineta) {
    schema.additionalProperty = [
      {
        '@type': 'PropertyValue',
        name: 'Propulsión',
        value: vehiculo.combustible,
      },
      ...(vehiculo.autonomiaKm
        ? [
            {
              '@type': 'PropertyValue',
              name: 'Autonomía estimada',
              value: `${vehiculo.autonomiaKm} km`,
            },
          ]
        : []),
    ];
  } else {
    schema.vehicleModelDate = String(vehiculo.anio);
    schema.vehicleTransmission = vehiculo.transmision;
    schema.fuelType = vehiculo.combustible;
    schema.seatingCapacity = vehiculo.capacidadPasajeros;
    schema.mileageFromOdometer = {
      '@type': 'QuantitativeValue',
      value: vehiculo.kilometraje,
      unitCode: 'KMT',
    };
  }

  if (opciones?.calificacion && opciones.calificacion.reviewCount > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: opciones.calificacion.ratingValue,
      reviewCount: opciones.calificacion.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}

/**
 * Genera `CollectionPage` con `ItemList` para catálogos, categorías, sedes y directorios.
 */
export function buildCollectionItemListSchema(opciones: {
  url: string;
  name: string;
  description: string;
  items: readonly CollectionItemEntry[];
  siteUrl?: string;
}): JsonLdNode {
  const base = resolveSiteUrl(opciones.siteUrl);
  const canonical = normalizarUrlCanonica(opciones.url, base);

  return {
    '@type': 'CollectionPage',
    '@id': `${canonical}#collection`,
    name: opciones.name,
    description: opciones.description,
    url: canonical,
    inLanguage: 'es-CO',
    isPartOf: {
      '@id': `${base}/#website`,
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: opciones.items.length,
      itemListElement: opciones.items.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.name,
        url: normalizarUrlCanonica(item.url, base),
        ...(item.image ? { image: aUrlAbsoluta(item.image, base) } : {}),
      })),
    },
  };
}

/**
 * Genera la jerarquía de migas de pan Schema.org `BreadcrumbList`.
 */
export function buildBreadcrumbSchema(
  items: readonly BreadcrumbItem[],
  siteUrl: string = CANONICAL_SITE_URL
): JsonLdNode {
  const base = resolveSiteUrl(siteUrl);
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: normalizarUrlCanonica(item.path, base),
    })),
  };
}

/**
 * Genera esquema `FAQPage` estrictamente emparejado con las preguntas visibles en HTML.
 */
export function buildFaqSchema(items: readonly FaqSeoItem[]): JsonLdNode {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

/**
 * Genera esquema `SoftwareApplication` para la landing B2B de operadores y rentadoras (`/para-patios`).
 */
export function buildSoftwareApplicationSchema(
  siteUrl: string = CANONICAL_SITE_URL
): JsonLdNode {
  const base = resolveSiteUrl(siteUrl);
  const pageUrl = normalizarUrlCanonica('/para-patios', base);
  return {
    '@type': 'SoftwareApplication',
    '@id': `${pageUrl}#software`,
    name: 'FlotaX — Sistema Operativo para Rentadoras de Vehículos',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, iOS PWA, Android PWA',
    url: pageUrl,
    inLanguage: 'es-CO',
    description:
      'Software móvil para alquiler de flotas de vehículos: reservas, calendario de disponibilidad, peritaje fotográfico R2, caja operativa y catálogo anti-fuga por sede.',
    publisher: {
      '@id': `${base}/#organization`,
    },
  };
}
