import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { KVNamespace } from '@cloudflare/workers-types';
import type { AppDb } from '../src/lib/db.ts';
import {
  obtenerLocalPorSlugOId,
  registrarLocalEnMemoria,
  limpiarCacheLocalesMemoria,
  type LocalPublicoContexto,
} from '../src/lib/flota/locales-captacion.ts';
import {
  resolveLocalActivo,
  invalidarCacheLocalActivo,
} from '../src/lib/auth/session.ts';
import { generarEtagAlquileresEnProceso } from '../src/pages/api/alquileres/en-proceso.ts';
import {
  DEFAULT_TIEMPOS_ALQUILER_PROCESO,
  type AlquilerEnProcesoItem,
} from '../src/lib/dashboard/alquileres-proceso.ts';
import {
  buscarDireccionesMapbox,
  geocodificarInversaMapbox,
  PATIO_COORDENADAS_DEFECTO,
  POLITICA_DOMICILIO_DEFECTO,
} from '../src/lib/ubicacion/index.ts';
import {
  rutasCalientes,
  prefetchHtml,
  tieneSnapshotFresco,
  tienePrefetchEnVuelo,
  invalidarCacheNavegacionMemoria,
} from '../src/lib/pwa/navigation-cache.ts';

function crearMockKvConConteo() {
  const store = new Map<string, string>();
  let reads = 0;
  let writes = 0;
  let deletes = 0;

  const kv = {
    get: async (key: string) => {
      reads += 1;
      return store.get(key) ?? null;
    },
    put: async (key: string, value: string) => {
      writes += 1;
      store.set(key, value);
    },
    delete: async (key: string) => {
      deletes += 1;
      store.delete(key);
    },
  } as unknown as KVNamespace;

  return {
    kv,
    store,
    getStats: () => ({ reads, writes, deletes }),
  };
}

describe('Optimizaciones de servidor, KV y prefetch (Fases 1-3)', () => {
  test('obtenerLocalPorSlugOId usa caché TTL en memoria antes de consultar D1', async () => {
    limpiarCacheLocalesMemoria();
    let consultasD1 = 0;

    const filaLocal = {
      id: 'local-cache-test',
      nombre: 'Patio Cache Test',
      slug: 'patio-cache-test',
      ciudad: 'Medellín',
      direccion: 'Calle 10 #40-20',
      latitud: 6.21,
      longitud: -75.57,
      telefono: '3001234567',
      activo: true,
    };

    const mockDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              consultasD1 += 1;
              return [filaLocal];
            },
          }),
        }),
      }),
    } as unknown as AppDb;

    const primero = await obtenerLocalPorSlugOId('patio-cache-test', mockDb);
    const segundo = await obtenerLocalPorSlugOId('local-cache-test', mockDb);
    const tercero = await obtenerLocalPorSlugOId('patio-cache-test', mockDb);

    assert.equal(primero?.id, 'local-cache-test');
    assert.equal(segundo?.slug, 'patio-cache-test');
    assert.equal(tercero?.nombre, 'Patio Cache Test');
    assert.equal(consultasD1, 1);

    // Registrar actualización refresca caché sin necesitar re-consulta
    const actualizado: LocalPublicoContexto = {
      ...filaLocal,
      nombre: 'Patio Cache Renovado',
    };
    registrarLocalEnMemoria(actualizado);
    const cuarto = await obtenerLocalPorSlugOId('patio-cache-test', mockDb);
    assert.equal(cuarto?.nombre, 'Patio Cache Renovado');
    assert.equal(consultasD1, 1);
  });

  test('resolveLocalActivo cachea en KV (env.SESSION) y se invalida explícitamente', async () => {
    const { kv, getStats } = crearMockKvConConteo();
    let consultasD1 = 0;

    const filaMiembro = {
      localId: 'local-kv-1',
      nombreLocal: 'Sede Norte KV',
      slugLocal: 'sede-norte-kv',
      ciudadLocal: 'Medellín',
      direccionLocal: null,
      latitudLocal: 6.21,
      longitudLocal: -75.57,
      telefonoLocal: null,
      rol: 'ADMIN' as const,
      duenoId: 'usr-1',
      localActivo: true,
      onboardingCompletado: true,
    };

    const mockDb = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () => ({
              limit: async () => {
                consultasD1 += 1;
                return [filaMiembro];
              },
            }),
          }),
        }),
      }),
    } as unknown as AppDb;

    const r1 = await resolveLocalActivo(mockDb, 'usr-1', null, 'local-kv-1', kv);
    const r2 = await resolveLocalActivo(mockDb, 'usr-1', null, 'local-kv-1', kv);

    assert.equal(r1?.id, 'local-kv-1');
    assert.equal(r2?.id, 'local-kv-1');
    assert.equal(consultasD1, 1);
    assert.equal(getStats().writes, 1);

    await invalidarCacheLocalActivo(kv, 'usr-1');
    assert.equal(getStats().deletes, 1);

    const r3 = await resolveLocalActivo(mockDb, 'usr-1', null, 'local-kv-1', kv);
    assert.equal(r3?.id, 'local-kv-1');
    assert.equal(consultasD1, 2);
  });

  test('generarEtagAlquileresEnProceso es determinista y cambia ante mutaciones', () => {
    const base: AlquilerEnProcesoItem[] = [
      {
        id: 'alq-1',
        codigoContrato: 'CTR-100',
        clienteNombre: 'Ana Gómez',
        clienteDocumento: '101010',
        placa: 'MOV-101',
        imagenUrl: '/api/multimedia/vehiculos/a.webp',
        estado: 'EN_PROCESO',
      },
    ];

    const etagA = generarEtagAlquileresEnProceso(base, DEFAULT_TIEMPOS_ALQUILER_PROCESO);
    const etagB = generarEtagAlquileresEnProceso(base, DEFAULT_TIEMPOS_ALQUILER_PROCESO);
    assert.equal(etagA, etagB);
    assert.match(etagA, /^W\/"[0-9a-f]{8}-[0-9a-f]+"$/);

    const modificado: AlquilerEnProcesoItem[] = [
      { ...base[0]!, estado: 'COMPLETADO' },
    ];
    const etagC = generarEtagAlquileresEnProceso(modificado, DEFAULT_TIEMPOS_ALQUILER_PROCESO);
    assert.notEqual(etagA, etagC);
  });

  test('buscarDireccionesMapbox y geocodificarInversaMapbox reusan caché KV sin gastar cuota ni red', async () => {
    const { kv, store } = crearMockKvConConteo();
    let llamadasFetch = 0;

    const mockFetch = (async (url: RequestInfo | URL) => {
      llamadasFetch += 1;
      const esReverse = String(url).includes('/reverse');
      return new Response(
        JSON.stringify({
          features: [
            {
              id: esReverse ? 'rev-1' : 'fwd-1',
              geometry: { coordinates: [-75.5668, 6.2089] },
              properties: {
                name: 'Carrera 35 #7-50',
                full_address: 'Carrera 35 #7-50, El Poblado, Medellín',
                place_formatted: 'El Poblado, Medellín',
                coordinates: { latitude: 6.2089, longitude: -75.5668 },
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const f1 = await buscarDireccionesMapbox({
      consulta: 'Cra 35 El Poblado',
      patio: PATIO_COORDENADAS_DEFECTO,
      politica: POLITICA_DOMICILIO_DEFECTO,
      token: 'pk.test-cache',
      kv,
      limiteDiario: 1,
      fetchImpl: mockFetch,
    });
    const f2 = await buscarDireccionesMapbox({
      consulta: '  cra 35 el poblado ',
      patio: PATIO_COORDENADAS_DEFECTO,
      politica: POLITICA_DOMICILIO_DEFECTO,
      token: 'pk.test-cache',
      kv,
      limiteDiario: 1,
      fetchImpl: mockFetch,
    });

    assert.equal(f1.ok, true);
    assert.equal(f2.ok, true);
    assert.equal(f2.sugerencias.length, 1);
    assert.equal(llamadasFetch, 1);

    // Reverse con límite diario 2 (1 ya usada por forward) -> segunda llamada viene de KV
    const r1 = await geocodificarInversaMapbox({
      latitud: 6.2089,
      longitud: -75.5668,
      patio: PATIO_COORDENADAS_DEFECTO,
      politica: POLITICA_DOMICILIO_DEFECTO,
      token: 'pk.test-cache',
      kv,
      limiteDiario: 2,
      fetchImpl: mockFetch,
    });
    const r2 = await geocodificarInversaMapbox({
      latitud: 6.20891,
      longitud: -75.56681,
      patio: PATIO_COORDENADAS_DEFECTO,
      politica: POLITICA_DOMICILIO_DEFECTO,
      token: 'pk.test-cache',
      kv,
      limiteDiario: 2,
      fetchImpl: mockFetch,
    });

    assert.equal(r1.origenDireccion, 'mapbox');
    assert.equal(r2.origenDireccion, 'mapbox');
    assert.equal(llamadasFetch, 2);
    assert.equal(store.get(`flotax:mapbox:geocode:${new Date().toISOString().slice(0, 10)}`), '2');
  });

  test('rutasCalientes prioriza rutas escalonadas en /admin y cliente excluyendo la ruta actual', () => {
    assert.deepEqual(rutasCalientes('/admin', true), [
      '/admin/reservas',
      '/admin/flota',
      '/admin/caja',
      '/admin/metricas',
    ]);
    assert.deepEqual(rutasCalientes('/admin/reservas', true), [
      '/admin/flota',
      '/admin/caja',
      '/admin/metricas',
      '/admin',
    ]);
    assert.deepEqual(rutasCalientes('/catalogo', true), ['/reservas', '/perfil']);
    assert.deepEqual(rutasCalientes('/reservas', true), ['/catalogo', '/perfil']);
    assert.deepEqual(rutasCalientes('/', false), ['/catalogo']);
  });

  test('prefetchHtml deduplica peticiones en vuelo y guarda snapshot fresco en memoria', async () => {
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevDocument = (globalThis as Record<string, unknown>).document;
    const prevFetch = globalThis.fetch;

    let llamadasFetch = 0;
    let resolverFetch!: (resp: Response) => void;

    const fakeHead = {
      querySelector: () => null,
      appendChild: () => undefined,
    };

    (globalThis as Record<string, unknown>).window = {
      location: {
        origin: 'https://flotax.innovaweb.pro',
        pathname: '/admin',
        search: '',
      },
    };
    (globalThis as Record<string, unknown>).document = {
      cookie: 'flotax_rev=rev-test-1',
      documentElement: {
        dataset: { autenticado: 'true', portalModo: 'ADMIN' },
      },
      head: fakeHead,
    };
    globalThis.fetch = (() => {
      llamadasFetch += 1;
      return new Promise<Response>((resolve) => {
        resolverFetch = resolve;
      });
    }) as typeof fetch;

    try {
      invalidarCacheNavegacionMemoria();
      const p1 = prefetchHtml('/admin/reservas');
      const p2 = prefetchHtml('/admin/reservas');

      assert.equal(llamadasFetch, 1);
      assert.equal(tienePrefetchEnVuelo('/admin/reservas'), true);
      assert.equal(tieneSnapshotFresco('/admin/reservas'), false);

      resolverFetch(
        new Response('<html><head></head><body>OK</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
      );

      await Promise.all([p1, p2]);
      assert.equal(tienePrefetchEnVuelo('/admin/reservas'), false);
      assert.equal(tieneSnapshotFresco('/admin/reservas'), true);

      // Una tercera llamada con snapshot fresco no vuelve a golpear red
      await prefetchHtml('/admin/reservas');
      assert.equal(llamadasFetch, 1);
    } finally {
      invalidarCacheNavegacionMemoria();
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevDocument === undefined) {
        delete (globalThis as Record<string, unknown>).document;
      } else {
        (globalThis as Record<string, unknown>).document = prevDocument;
      }
      globalThis.fetch = prevFetch;
    }
  });
});
