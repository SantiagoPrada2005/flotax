import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSmartPoller, type TimerHandle } from '../src/lib/requests/smart-poller.ts';

function crearEntornoSimulado(inicial?: { visible?: boolean; online?: boolean }) {
  let visible = inicial?.visible ?? true;
  let online = inicial?.online ?? true;
  let nowMs = 1_000_000;
  let nextTimerId = 1;
  const timers = new Map<number, { fn: () => void; at: number }>();
  const visListeners = new Set<() => void>();
  const netListeners = new Set<() => void>();

  return {
    env: {
      isVisible: () => visible,
      isOnline: () => online,
      now: () => nowMs,
      random: () => 0.5,
      setTimeout: (fn: () => void, ms: number) => {
        const id = nextTimerId++;
        timers.set(id, { fn, at: nowMs + ms });
        return id as unknown as TimerHandle;
      },
      clearTimeout: (id: TimerHandle) => {
        timers.delete(id as unknown as number);
      },
      subscribeVisibility: (onChange: () => void) => {
        visListeners.add(onChange);
        return () => visListeners.delete(onChange);
      },
      subscribeOnline: (onChange: () => void) => {
        netListeners.add(onChange);
        return () => netListeners.delete(onChange);
      },
    },
    getPendingDelays: () =>
      Array.from(timers.values()).map((t) => Math.max(0, t.at - nowMs)),
    async advanceBy(ms: number) {
      nowMs += ms;
      for (const [id, item] of Array.from(timers.entries())) {
        if (item.at <= nowMs) {
          timers.delete(id);
          item.fn();
          await Promise.resolve();
          await Promise.resolve();
        }
      }
    },
    async setVisible(next: boolean) {
      visible = next;
      for (const listener of Array.from(visListeners)) {
        listener();
      }
      await Promise.resolve();
      await Promise.resolve();
    },
    async setOnline(next: boolean) {
      online = next;
      for (const listener of Array.from(netListeners)) {
        listener();
      }
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe('createSmartPoller (visibilidad, conectividad y backoff)', () => {
  test('pausa cuando la pestaña pasa a oculta o sin red, y revalida al volver tras minFocusRefetchMs', async () => {
    const sim = crearEntornoSimulado({ visible: true, online: true });
    let ejecuciones = 0;

    const poller = createSmartPoller({
      intervalMs: 30_000,
      minFocusRefetchMs: 15_000,
      jitterRatio: 0,
      immediate: true,
      env: sim.env,
      run: async () => {
        ejecuciones += 1;
        return true;
      },
    });

    poller.start();
    await Promise.resolve();
    assert.equal(ejecuciones, 1);
    assert.deepEqual(sim.getPendingDelays(), [30_000]);

    // Ocultar pestaña limpia timers pendientes
    await sim.setVisible(false);
    assert.deepEqual(sim.getPendingDelays(), []);

    // Pasar 20s oculto no dispara nada
    await sim.advanceBy(20_000);
    assert.equal(ejecuciones, 1);

    // Al volver visible habiendo pasado > 15s, revalida de inmediato
    await sim.setVisible(true);
    assert.equal(ejecuciones, 2);

    // Caída de red también pausa
    await sim.setOnline(false);
    assert.deepEqual(sim.getPendingDelays(), []);

    poller.stop();
  });

  test('aplica backoff exponencial en fallos y resetea al recuperarse', async () => {
    const sim = crearEntornoSimulado({ visible: true, online: true });
    let debeFallar = true;
    let llamadas = 0;

    const poller = createSmartPoller({
      intervalMs: 10_000,
      maxBackoffMs: 80_000,
      jitterRatio: 0,
      immediate: false,
      env: sim.env,
      run: async () => {
        llamadas += 1;
        return !debeFallar;
      },
    });

    poller.start();
    assert.deepEqual(sim.getPendingDelays(), [10_000]);

    // Fallo 1 -> próximo delay 20_000
    await sim.advanceBy(10_000);
    assert.equal(llamadas, 1);
    assert.equal(poller.getEstado().fallosConsecutivos, 1);
    assert.deepEqual(sim.getPendingDelays(), [20_000]);

    // Fallo 2 -> próximo delay 40_000
    await sim.advanceBy(20_000);
    assert.equal(llamadas, 2);
    assert.equal(poller.getEstado().fallosConsecutivos, 2);
    assert.deepEqual(sim.getPendingDelays(), [40_000]);

    // Éxito -> resetea a 10_000
    debeFallar = false;
    await sim.advanceBy(40_000);
    assert.equal(llamadas, 3);
    assert.equal(poller.getEstado().fallosConsecutivos, 0);
    assert.deepEqual(sim.getPendingDelays(), [10_000]);

    poller.stop();
  });

  test('aborta la señal en curso cuando se llama stop()', async () => {
    const sim = crearEntornoSimulado({ visible: true, online: true });
    let abortado = false;

    const poller = createSmartPoller({
      intervalMs: 10_000,
      jitterRatio: 0,
      immediate: true,
      env: sim.env,
      run: (signal) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => {
            abortado = true;
            resolve();
          });
        }),
    });

    poller.start();
    assert.equal(abortado, false);
    poller.stop();
    assert.equal(abortado, true);
    assert.equal(poller.getEstado().activo, false);
  });
});
