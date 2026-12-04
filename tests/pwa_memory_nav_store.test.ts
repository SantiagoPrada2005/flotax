import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AlmacenNavegacionMemoria,
  extraerUrlsIslas,
  obtenerVentanaMemoria,
} from '../src/lib/pwa/memory-nav-store.ts';

describe('obtenerVentanaMemoria', () => {
  test('asigna ventana larga a catálogo público y fichas', () => {
    for (const ruta of ['/', '/catalogo', '/catalogo/', '/c/patio-norte', '/vehiculos/v-1']) {
      assert.deepEqual(
        obtenerVentanaMemoria(ruta),
        { frescoMs: 60_000, swrMs: 300_000 },
        ruta
      );
    }
  });

  test('asigna 30s fresco y 180s SWR a admin y rutas personales de cliente', () => {
    for (const ruta of [
      '/admin',
      '/admin/flota',
      '/admin/reservas',
      '/admin/metricas',
      '/admin/caja',
      '/reservas',
      '/reservas/R-100',
      '/perfil',
      '/notificaciones',
      '/configuracion',
    ]) {
      assert.deepEqual(
        obtenerVentanaMemoria(ruta),
        { frescoMs: 30_000, swrMs: 180_000 },
        ruta
      );
    }
  });

  test('excluye autenticación, formularios/wizards y endpoints internos', () => {
    for (const ruta of [
      '/login',
      '/registro',
      '/home',
      '/offline',
      '/alquilar/123',
      '/reservas/R-100/entrega',
      '/admin/reservas/R-100/entrega',
      '/admin/flota/nuevo',
      '/admin/flota/v-1/editar',
      '/admin/flota/v-1/disponibilidad',
      '/api/auth/session',
      '/_actions/reservas/crear',
    ]) {
      assert.equal(obtenerVentanaMemoria(ruta), null, ruta);
    }
  });
});

describe('AlmacenNavegacionMemoria', () => {
  test('devuelve fresh, stale y miss según edad del snapshot', () => {
    const almacen = new AlmacenNavegacionMemoria(12);
    const t0 = 1_000_000;

    assert.equal(almacen.guardar('/admin/flota', '<html>flota</html>', 'rev-1', 'true|ADMIN', t0), true);

    const fresco = almacen.obtener('/admin/flota', 'rev-1', 'true|ADMIN', t0 + 15_000);
    assert.deepEqual(fresco, { estado: 'fresh', html: '<html>flota</html>' });

    const stale = almacen.obtener('/admin/flota', 'rev-1', 'true|ADMIN', t0 + 45_000);
    assert.deepEqual(stale, { estado: 'stale', html: '<html>flota</html>' });

    const expirado = almacen.obtener('/admin/flota', 'rev-1', 'true|ADMIN', t0 + 181_000);
    assert.deepEqual(expirado, { estado: 'miss' });
  });

  test('invalida todo el almacén al cambiar flotax_rev o contexto de sesión/portal', () => {
    const almacen = new AlmacenNavegacionMemoria(12);
    const t0 = 2_000_000;

    almacen.guardar('/admin', '<html>admin</html>', 'rev-1', 'true|ADMIN', t0);
    almacen.guardar('/admin/caja', '<html>caja</html>', 'rev-1', 'true|ADMIN', t0);
    assert.equal(almacen.size, 2);

    // Mutación cambia la cookie flotax_rev
    const trasMutacion = almacen.obtener('/admin', 'rev-2', 'true|ADMIN', t0 + 1_000);
    assert.deepEqual(trasMutacion, { estado: 'miss' });
    assert.equal(almacen.size, 0);

    // Guardar bajo nueva revisión y cambiar contexto de portal/sesión
    almacen.guardar('/catalogo', '<html>cat</html>', 'rev-2', 'true|CLIENTE', t0 + 2_000);
    const trasLogout = almacen.obtener('/catalogo', 'rev-2', 'false|CLIENTE', t0 + 3_000);
    assert.deepEqual(trasLogout, { estado: 'miss' });
    assert.equal(almacen.size, 0);
  });

  test('evicta la entrada menos recientemente usada al superar maxEntradas', () => {
    const almacen = new AlmacenNavegacionMemoria(2);
    const t0 = 3_000_000;

    almacen.guardar('/admin', '<html>1</html>', 'rev-1', 'true|ADMIN', t0);
    almacen.guardar('/admin/flota', '<html>2</html>', 'rev-1', 'true|ADMIN', t0);

    // Acceder /admin para promoverla en LRU
    assert.equal(almacen.obtener('/admin', 'rev-1', 'true|ADMIN', t0 + 100).estado, 'fresh');

    // Insertar una tercera ruta debe evictar /admin/flota
    almacen.guardar('/admin/caja', '<html>3</html>', 'rev-1', 'true|ADMIN', t0 + 200);
    assert.equal(almacen.size, 2);
    assert.equal(almacen.obtener('/admin/flota', 'rev-1', 'true|ADMIN', t0 + 300).estado, 'miss');
    assert.equal(almacen.obtener('/admin', 'rev-1', 'true|ADMIN', t0 + 300).estado, 'fresh');
    assert.equal(almacen.obtener('/admin/caja', 'rev-1', 'true|ADMIN', t0 + 300).estado, 'fresh');
  });
});

describe('extraerUrlsIslas', () => {
  test('extrae módulos únicos de component-url y renderer-url', () => {
    const html = `
      <astro-island component-url="/_astro/FleetInventoryManager.abc123.js" renderer-url="/_astro/client.xyz.js"></astro-island>
      <astro-island component-url="/_astro/TopBarIsland.def456.js" renderer-url="/_astro/client.xyz.js"></astro-island>
    `;
    assert.deepEqual(extraerUrlsIslas(html), [
      '/_astro/FleetInventoryManager.abc123.js',
      '/_astro/client.xyz.js',
      '/_astro/TopBarIsland.def456.js',
    ]);
  });
});
