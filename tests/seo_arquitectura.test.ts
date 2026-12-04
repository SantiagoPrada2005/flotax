import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  CANONICAL_SITE_URL,
  esEntornoIndexable,
  esRutaPrivadaNoIndex,
  escaparXml,
  formatearDescripcionSeo,
  formatearTituloSeo,
  normalizarUrlCanonica,
} from '../src/lib/seo/config.ts';
import {
  buildAutoRentalSchema,
  buildVehicleProductSchema,
  composeSchemaGraph,
} from '../src/lib/seo/schema.ts';
import {
  generarRobotsTxt,
  generarSitemapXml,
} from '../src/lib/seo/sitemap.ts';
import { generarLlmsTxt } from '../src/lib/seo/llms.ts';
import {
  calcularSegmentosActivosSeo,
  normalizarSlugCiudad,
} from '../src/lib/seo/taxonomia.ts';
import { seleccionarDestacadosLanding } from '../src/lib/flota/repositorio.ts';
import { resolverPoliticaCacheHtml } from '../src/lib/pwa/cache-policy.ts';
import type { VehiculoItem } from '../src/lib/flota/types.ts';
import type { LocalPublicoContexto } from '../src/lib/flota/locales-captacion.ts';
import type { PoliticaLocalSelect } from '../src/db/schema/index.ts';

function crearVehiculoPrueba(overrides: Partial<VehiculoItem> = {}): VehiculoItem {
  return {
    id: 'veh-mazda-cx30',
    localId: 'loc-med',
    localNombre: 'Patio Poblado',
    localSlug: 'patio-poblado',
    localCiudad: 'Medellín',
    marca: 'Mazda',
    modelo: 'CX-30 Touring',
    anio: 2024,
    categoria: 'SUV',
    categoriaEtiqueta: 'SUV Compacta',
    placa: 'FLX-801',
    estado: 'DISPONIBLE',
    precioDia: 240000,
    depositoGarantia: 700000,
    transmision: 'Automática',
    combustible: 'Gasolina',
    capacidadPasajeros: 5,
    kilometraje: 18500,
    imagenUrl: '/api/multimedia/vehiculos/veh-mazda-cx30/portada.webp',
    descripcion: 'Camioneta SUV cómoda y segura para ciudad y carretera.',
    aceleracion: '8.5 s',
    velocidadMaxima: '195 km/h',
    rating: 4.9,
    autonomiaOdo: '18500 km',
    ...overrides,
  };
}

function crearLocalPrueba(overrides: Partial<LocalPublicoContexto> = {}): LocalPublicoContexto {
  return {
    id: 'loc-med',
    nombre: 'Patio Poblado',
    slug: 'patio-poblado',
    ciudad: 'Medellín',
    direccion: 'Cra 43A #10-45',
    latitud: 6.2088,
    longitud: -75.5697,
    telefono: '+57 300 450 8890',
    ...overrides,
  };
}

describe('SEO config y entorno', () => {
  test('esEntornoIndexable solo habilita flotax.innovaweb.pro fuera de preview', () => {
    assert.equal(esEntornoIndexable('https://flotax.innovaweb.pro/', 'development'), true);
    assert.equal(esEntornoIndexable('https://flotax.innovaweb.pro/catalogo', undefined), true);
    assert.equal(esEntornoIndexable('https://flotax.innovaweb.pro/', 'preview'), false);
    assert.equal(esEntornoIndexable('https://preview.flotax.innovaweb.pro/', 'preview'), false);
    assert.equal(esEntornoIndexable('https://flotax.workers.dev/', 'development'), false);
    assert.equal(esEntornoIndexable('http://localhost:4321/', 'development'), false);
  });

  test('normalizarUrlCanonica elimina query strings y trailing slashes no raíz', () => {
    assert.equal(normalizarUrlCanonica('/', CANONICAL_SITE_URL), 'https://flotax.innovaweb.pro/');
    assert.equal(normalizarUrlCanonica('/catalogo/?q=mazda#top', CANONICAL_SITE_URL), 'https://flotax.innovaweb.pro/catalogo');
    assert.equal(normalizarUrlCanonica('/c/patio-norte/', CANONICAL_SITE_URL), 'https://flotax.innovaweb.pro/c/patio-norte');
  });

  test('formatearTituloSeo y formatearDescripcionSeo respetan límites sin cortes bruscos', () => {
    const titulo = formatearTituloSeo('Alquilar Mercedes-Benz EQB 350 4MATIC Luxury 2025 en Medellín', 60);
    assert.ok(titulo.length <= 60, `Título excede 60: ${titulo}`);
    assert.ok(titulo.endsWith('| FlotaX'));

    const desc = formatearDescripcionSeo('a '.repeat(120), 158);
    assert.ok(desc.length <= 158);
  });

  test('esRutaPrivadaNoIndex protege rutas privadas y permite fotos públicas de catálogo', () => {
    assert.equal(esRutaPrivadaNoIndex('/admin/flota'), true);
    assert.equal(esRutaPrivadaNoIndex('/alquilar/veh-1'), true);
    assert.equal(esRutaPrivadaNoIndex('/animacion'), true);
    assert.equal(esRutaPrivadaNoIndex('/api/admin/seed'), true);
    assert.equal(esRutaPrivadaNoIndex('/api/multimedia/vehiculos/v1/foto.webp'), false);
    assert.equal(esRutaPrivadaNoIndex('/vehiculos/v1'), false);
  });
});

describe('robots.txt y sitemap.xml', () => {
  test('generarRobotsTxt bloquea preview y habilita fotos R2 + sitemap en producción', () => {
    const previewTxt = generarRobotsTxt('https://preview.flotax.innovaweb.pro/robots.txt', 'preview');
    assert.ok(previewTxt.includes('Disallow: /'));
    assert.ok(!previewTxt.includes('Sitemap:'));

    const prodTxt = generarRobotsTxt('https://flotax.innovaweb.pro/robots.txt', 'development');
    assert.ok(prodTxt.includes('Allow: /api/multimedia/vehiculos/'));
    assert.ok(prodTxt.includes('Allow: /llms.txt'));
    assert.ok(prodTxt.includes('Disallow: /admin/'));
    assert.ok(prodTxt.includes('Sitemap: https://flotax.innovaweb.pro/sitemap.xml'));
  });

  test('generarLlmsTxt genera índice GEO válido con NAP sin exponer correos', () => {
    const locales = [crearLocalPrueba()];
    const vehiculos = [crearVehiculoPrueba()];
    const seg = calcularSegmentosActivosSeo(vehiculos, locales);
    const llms = generarLlmsTxt({
      siteUrl: CANONICAL_SITE_URL,
      categorias: seg.categorias,
      ciudades: seg.ciudades,
      locales,
      totalVehiculos: vehiculos.length,
    });

    assert.ok(llms.startsWith('# FlotaX'));
    assert.ok(llms.includes('https://flotax.innovaweb.pro/alquiler/suvs'));
    assert.ok(llms.includes('https://flotax.innovaweb.pro/c/patio-poblado'));
    assert.ok(llms.includes('+57 300 450 8890'));
    assert.equal(/@[a-z0-9.-]+\.[a-z]{2,}/i.test(llms), false);
  });

  test('generarSitemapXml escapa entidades XML y serializa image:image', () => {
    const xml = generarSitemapXml([
      {
        loc: 'https://flotax.innovaweb.pro/vehiculos/v&1',
        lastmod: '2026-12-01',
        changefreq: 'daily',
        priority: '0.75',
        images: [
          {
            loc: 'https://flotax.innovaweb.pro/api/multimedia/vehiculos/v1/foto.webp?v=1&a=2',
            title: 'Mazda <CX-30>',
          },
        ],
      },
    ]);

    assert.ok(xml.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
    assert.ok(xml.includes('<loc>https://flotax.innovaweb.pro/vehiculos/v&amp;1</loc>'));
    assert.ok(xml.includes('<image:title>Mazda &lt;CX-30&gt;</image:title>'));
    assert.ok(!xml.includes('/catalogo/patio-norte'));
  });
});

describe('Schema.org JSON-LD sin spam', () => {
  test('buildVehicleProductSchema nunca fabrica aggregateRating cuando no hay reseñas reales', () => {
    const vehiculo = crearVehiculoPrueba();
    const sinResenas = buildVehicleProductSchema(vehiculo, CANONICAL_SITE_URL, {
      local: crearLocalPrueba(),
      calificacion: null,
      fechaBaseISO: '2026-12-04',
    });

    assert.equal(sinResenas.aggregateRating, undefined);
    assert.deepEqual(sinResenas['@type'], ['Car', 'Product']);

    const conResenas = buildVehicleProductSchema(vehiculo, CANONICAL_SITE_URL, {
      local: crearLocalPrueba(),
      calificacion: { ratingValue: 4.7, reviewCount: 12 },
      fechaBaseISO: '2026-12-04',
    });

    assert.deepEqual(conResenas.aggregateRating, {
      '@type': 'AggregateRating',
      ratingValue: 4.7,
      reviewCount: 12,
      bestRating: 5,
      worstRating: 1,
    });
  });

  test('PATINETA usa @type Product puro sin propiedades inválidas de Car', () => {
    const patineta = crearVehiculoPrueba({
      id: 'veh-scooter',
      categoria: 'PATINETA',
      categoriaEtiqueta: 'Scooter Eléctrico',
      combustible: 'Eléctrico',
      autonomiaKm: 45,
    });

    const schema = buildVehicleProductSchema(patineta, CANONICAL_SITE_URL);
    assert.equal(schema['@type'], 'Product');
    assert.equal(schema.vehicleTransmission, undefined);
    assert.ok(Array.isArray(schema.additionalProperty));
  });

  test('buildAutoRentalSchema local emite geo, horarios y área de domicilio', () => {
    const local = crearLocalPrueba();
    const politica: PoliticaLocalSelect = {
      id: 'pol-1',
      localId: 'loc-med',
      abonoMinimoPct: 30,
      coberturaPericialPct: 0,
      horaApertura: '08:00',
      horaCierre: '19:00',
      recargoMoraDiariaPct: 200,
      recargoAdminFotomultaPct: 30,
      domicilioHabilitado: true,
      radioCoberturaKm: 12,
      kmIncluidosDomicilio: 5,
      tarifaDomicilioBase: 15000,
      tarifaDomicilioPorKm: 3000,
      zonaCoberturaEtiqueta: 'Valle de Aburrá',
      cargoLavadoEstandar: 45000,
      limiteKmDiario: null,
      cargoKmAdicional: 0,
      nitArrendador: null,
      representanteLegal: null,
      municipioContractual: 'Medellín, Antioquia',
      diasRetencionEvidencia: 90,
      creadoEn: new Date(),
      actualizadoEn: new Date(),
    };

    const schema = buildAutoRentalSchema(CANONICAL_SITE_URL, {
      local,
      politica,
      calificacion: null,
    });
    const graph = composeSchemaGraph([schema]);
    assert.equal(graph['@context'], 'https://schema.org');
    assert.ok(Array.isArray(graph['@graph']));
    assert.equal(schema.aggregateRating, undefined);
    assert.ok(schema.geo);
    assert.ok(schema.openingHoursSpecification);
    assert.ok(schema.areaServed);

    const globalSchema = buildAutoRentalSchema(CANONICAL_SITE_URL);
    assert.equal(globalSchema.telephone, '+57 300 450 8890');
    assert.ok(globalSchema.address);
  });
});

describe('Taxonomía programática anti-thin-content y caché', () => {
  test('calcularSegmentosActivosSeo solo expone ciudades y combinaciones con unidades activas', () => {
    const locales = [
      crearLocalPrueba({ id: 'loc-med', ciudad: 'Medellín' }),
      crearLocalPrueba({ id: 'loc-bog', slug: 'patio-bogota', nombre: 'Patio Bogotá', ciudad: 'Bogotá' }),
    ];
    const vehiculos = [
      crearVehiculoPrueba({ id: 'v1', localId: 'loc-med', categoria: 'SUV', precioDia: 220000 }),
      crearVehiculoPrueba({ id: 'v2', localId: 'loc-bog', localCiudad: 'Bogotá', categoria: 'MOTO', estado: 'FUERA_SERVICIO' }),
    ];

    const seg = calcularSegmentosActivosSeo(vehiculos, locales);
    assert.equal(seg.ciudades.length, 1);
    assert.equal(seg.ciudades[0]?.slug, 'medellin');
    assert.equal(seg.categorias.map((c) => c.categoria.slug).includes('suvs'), true);
    assert.equal(seg.categorias.map((c) => c.categoria.slug).includes('motos'), false);
    assert.equal(normalizarSlugCiudad('Bogotá D.C.'), 'bogota-d-c');
    assert.equal(escaparXml('a & b'), 'a &amp; b');
  });

  test('cache-policy cubre nuevas rutas SEO públicas y no-store en /animacion', () => {
    assert.equal(resolverPoliticaCacheHtml('/animacion'), 'no-store');
    const alq = resolverPoliticaCacheHtml('/alquiler/suvs/medellin');
    const b2b = resolverPoliticaCacheHtml('/para-patios');
    assert.ok(alq && alq !== 'no-store' && alq.ttlSegundos === 30);
    assert.ok(b2b && b2b !== 'no-store' && b2b.ttlSegundos === 60);
    assert.equal(resolverPoliticaCacheHtml('/llms.txt'), null);
  });

  test('seleccionarDestacadosLanding deduplica modelos y diversifica categorías', () => {
    const lista = [
      crearVehiculoPrueba({ id: 's1', marca: 'Mazda', modelo: 'CX-30', categoria: 'SUV' }),
      crearVehiculoPrueba({ id: 's2', marca: 'Mazda', modelo: 'CX-30', categoria: 'SUV' }),
      crearVehiculoPrueba({ id: 'm1', marca: 'Yamaha', modelo: 'MT-03', categoria: 'MOTO' }),
      crearVehiculoPrueba({ id: 'c1', marca: 'Mazda', modelo: '3', categoria: 'SEDAN' }),
      crearVehiculoPrueba({ id: 'p1', marca: 'Striker', modelo: 'X', categoria: 'PATINETA' }),
    ];
    const seleccion = seleccionarDestacadosLanding(lista, 6);
    assert.equal(seleccion.length, 4);
    assert.equal(new Set(seleccion.map((v) => `${v.marca}-${v.modelo}`)).size, 4);
  });
});
