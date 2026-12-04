import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryCache } from '../src/lib/requests/query-cache.ts';

describe('QueryCache (singleflight, LRU, SWR e invalidación)', () => {
  test('deduplica peticiones concurrentes bajo la misma clave (singleflight)', async () => {
    let llamadas = 0;
    let resolver!: (valor: number) => void;
    const cache = new QueryCache(16);

    const fetcher = () => {
      llamadas += 1;
      return new Promise<number>((res) => {
        resolver = res;
      });
    };

    const p1 = cache.fetch('notificaciones:contador', fetcher);
    const p2 = cache.fetch('notificaciones:contador', fetcher);
    const p3 = cache.fetch('notificaciones:contador', fetcher);

    assert.equal(llamadas, 1);
    assert.equal(cache.inFlightCount(), 1);

    resolver(7);
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    assert.deepEqual([r1, r2, r3], [7, 7, 7]);
    assert.equal(cache.inFlightCount(), 0);
  });

  test('sirve hit fresco sin red y revalida una sola vez en ventana SWR sin envenenar en fallo', async () => {
    let ahora = 1_000_000;
    let llamadas = 0;
    const cache = new QueryCache(16, () => ahora);

    const v1 = await cache.fetch(
      'k1',
      async () => {
        llamadas += 1;
        return 'primero';
      },
      { staleTimeMs: 10_000, swrTimeMs: 30_000 }
    );
    assert.equal(v1, 'primero');
    assert.equal(llamadas, 1);

    // Dentro de staleTimeMs -> hit fresco
    ahora += 5_000;
    const v2 = await cache.fetch(
      'k1',
      async () => {
        llamadas += 1;
        return 'segundo';
      },
      { staleTimeMs: 10_000, swrTimeMs: 30_000 }
    );
    assert.equal(v2, 'primero');
    assert.equal(llamadas, 1);

    // En ventana SWR (10s..30s) -> retorna previo y revalida en background; si falla conserva 'primero'
    ahora += 15_000;
    const v3 = await cache.fetch(
      'k1',
      async () => {
        llamadas += 1;
        throw new Error('fallo de red transitorio');
      },
      { staleTimeMs: 10_000, swrTimeMs: 30_000 }
    );
    assert.equal(v3, 'primero');
    assert.equal(llamadas, 2);

    await new Promise((res) => setTimeout(res, 10));
    assert.equal(cache.get<string>('k1'), 'primero');
  });

  test('no guarda errores en caché cuando falla un miss inicial', async () => {
    const cache = new QueryCache(16);
    let intento = 0;

    await assert.rejects(
      () =>
        cache.fetch('fail', async () => {
          intento += 1;
          throw new Error('boom');
        }),
      /boom/
    );

    assert.equal(cache.get('fail'), undefined);
    const ok = await cache.fetch('fail', async () => {
      intento += 1;
      return 'recuperado';
    });
    assert.equal(ok, 'recuperado');
    assert.equal(intento, 2);
  });

  test('evicta entrada menos recientemente usada al superar maxEntradas', () => {
    const cache = new QueryCache(2);
    cache.set('a', 1);
    cache.set('b', 2);
    // Leer via fetch fresco promueve 'a'
    void cache.fetch('a', async () => 99, { staleTimeMs: 60_000 });
    cache.set('c', 3);

    assert.equal(cache.size, 2);
    assert.equal(cache.get('b'), undefined);
    assert.equal(cache.get('a'), 1);
    assert.equal(cache.get('c'), 3);
  });

  test('soporta invalidación por prefijo y notifica suscriptores', () => {
    const cache = new QueryCache(16);
    let eventos = 0;
    const unsub = cache.subscribe('geo:fwd:1', () => {
      eventos += 1;
    });

    cache.set('geo:fwd:1', 'A');
    cache.set('geo:fwd:2', 'B');
    cache.set('clientes:1', 'C');
    assert.equal(eventos, 1);

    cache.invalidate('geo:');
    assert.equal(cache.get('geo:fwd:1'), undefined);
    assert.equal(cache.get('geo:fwd:2'), undefined);
    assert.equal(cache.get('clientes:1'), 'C');
    assert.equal(eventos, 2);

    unsub();
    cache.set('geo:fwd:1', 'Z');
    assert.equal(eventos, 2);
  });
});
