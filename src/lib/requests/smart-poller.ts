/**
 * Programador de sondeo inteligente para islas React 19:
 * - Pausa por completo cuando la pestaña está oculta o sin conexión.
 * - Revalida al volver a primer plano/red si superó `minFocusRefetchMs`.
 * - Aplica backoff exponencial con jitter ante errores de red/servidor.
 * - Cancela peticiones en vuelo limpiamente con `AbortController`.
 */

export type TimerHandle = ReturnType<typeof setTimeout>;

export interface PollerEnv {
  readonly isVisible?: (() => boolean) | undefined;
  readonly isOnline?: (() => boolean) | undefined;
  readonly now?: (() => number) | undefined;
  readonly random?: (() => number) | undefined;
  readonly setTimeout?: ((fn: () => void, ms: number) => TimerHandle) | undefined;
  readonly clearTimeout?: ((id: TimerHandle) => void) | undefined;
  readonly subscribeVisibility?: ((onChange: () => void) => () => void) | undefined;
  readonly subscribeOnline?: ((onChange: () => void) => () => void) | undefined;
}

interface ResolvedPollerEnv {
  readonly isVisible: () => boolean;
  readonly isOnline: () => boolean;
  readonly now: () => number;
  readonly random: () => number;
  readonly setTimeout: (fn: () => void, ms: number) => TimerHandle;
  readonly clearTimeout: (id: TimerHandle) => void;
  readonly subscribeVisibility: (onChange: () => void) => () => void;
  readonly subscribeOnline: (onChange: () => void) => () => void;
}

export interface SmartPollerOptions {
  readonly intervalMs: number;
  readonly maxBackoffMs?: number | undefined;
  readonly minFocusRefetchMs?: number | undefined;
  readonly jitterRatio?: number | undefined;
  readonly immediate?: boolean | undefined;
  readonly run: (signal: AbortSignal) => Promise<boolean | void>;
  readonly env?: PollerEnv | undefined;
}

export interface SmartPoller {
  start(): void;
  stop(): void;
  triggerNow(): void;
  getEstado(): {
    readonly activo: boolean;
    readonly fallosConsecutivos: number;
  };
}

function crearEntornoNavegador(): ResolvedPollerEnv {
  return {
    isVisible: () =>
      typeof document === 'undefined' || document.visibilityState === 'visible',
    isOnline: () =>
      typeof navigator === 'undefined' || navigator.onLine !== false,
    now: () => Date.now(),
    random: () => Math.random(),
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    subscribeVisibility: (onChange) => {
      if (typeof document === 'undefined') return () => {};
      document.addEventListener('visibilitychange', onChange);
      return () => document.removeEventListener('visibilitychange', onChange);
    },
    subscribeOnline: (onChange) => {
      if (typeof window === 'undefined') return () => {};
      window.addEventListener('online', onChange);
      window.addEventListener('offline', onChange);
      return () => {
        window.removeEventListener('online', onChange);
        window.removeEventListener('offline', onChange);
      };
    },
  };
}

export function createSmartPoller(options: SmartPollerOptions): SmartPoller {
  const navegador = crearEntornoNavegador();
  const env: ResolvedPollerEnv = {
    isVisible: options.env?.isVisible ?? navegador.isVisible,
    isOnline: options.env?.isOnline ?? navegador.isOnline,
    now: options.env?.now ?? navegador.now,
    random: options.env?.random ?? navegador.random,
    setTimeout: options.env?.setTimeout ?? navegador.setTimeout,
    clearTimeout: options.env?.clearTimeout ?? navegador.clearTimeout,
    subscribeVisibility:
      options.env?.subscribeVisibility ?? navegador.subscribeVisibility,
    subscribeOnline: options.env?.subscribeOnline ?? navegador.subscribeOnline,
  };

  const baseMs = Math.max(1_000, options.intervalMs);
  const maxBackoffMs = Math.max(baseMs, options.maxBackoffMs ?? Math.max(baseMs * 8, 300_000));
  const minFocusRefetchMs = Math.max(0, options.minFocusRefetchMs ?? Math.min(baseMs, 15_000));
  const jitterRatio = Math.min(0.5, Math.max(0, options.jitterRatio ?? 0.15));

  let activo = false;
  let enEjecucion = false;
  let fallosConsecutivos = 0;
  let ultimoIntentoEn = 0;
  let timerId: TimerHandle | undefined;
  let activeController: AbortController | null = null;
  let unsubscribeVisibility: (() => void) | null = null;
  let unsubscribeOnline: (() => void) | null = null;

  const limpiarTimer = () => {
    if (timerId !== undefined) {
      env.clearTimeout(timerId);
      timerId = undefined;
    }
  };

  const calcularEsperaMs = (): number => {
    const multiplicador = fallosConsecutivos > 0 ? 2 ** fallosConsecutivos : 1;
    const base = Math.min(maxBackoffMs, baseMs * multiplicador);
    if (jitterRatio === 0) {
      return Math.round(base);
    }
    const factor = 1 + (env.random() * 2 - 1) * jitterRatio;
    return Math.max(500, Math.round(base * factor));
  };

  const puedeEjecutar = (): boolean => activo && env.isVisible() && env.isOnline();

  const programarSiguiente = (delayMs?: number) => {
    limpiarTimer();
    if (!puedeEjecutar()) {
      return;
    }
    const espera = Math.max(0, delayMs ?? calcularEsperaMs());
    timerId = env.setTimeout(() => {
      timerId = undefined;
      void ejecutarCiclo();
    }, espera);
  };

  const ejecutarCiclo = async (): Promise<void> => {
    if (!puedeEjecutar() || enEjecucion) {
      return;
    }

    enEjecucion = true;
    ultimoIntentoEn = env.now();
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    try {
      const resultado = await options.run(controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      if (resultado === false) {
        fallosConsecutivos += 1;
      } else {
        fallosConsecutivos = 0;
      }
    } catch {
      if (!controller.signal.aborted) {
        fallosConsecutivos += 1;
      }
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
      enEjecucion = false;
      if (puedeEjecutar()) {
        programarSiguiente();
      }
    }
  };

  const alCambiarEstadoEntorno = () => {
    if (!activo) {
      return;
    }
    if (!env.isVisible() || !env.isOnline()) {
      limpiarTimer();
      activeController?.abort();
      activeController = null;
      return;
    }

    const transcurrido = ultimoIntentoEn === 0 ? Infinity : env.now() - ultimoIntentoEn;
    if (transcurrido >= minFocusRefetchMs) {
      limpiarTimer();
      void ejecutarCiclo();
    } else {
      const restante = Math.max(minFocusRefetchMs - transcurrido, 0);
      programarSiguiente(restante);
    }
  };

  return {
    start() {
      if (activo) {
        return;
      }
      activo = true;
      unsubscribeVisibility = env.subscribeVisibility(alCambiarEstadoEntorno);
      unsubscribeOnline = env.subscribeOnline(alCambiarEstadoEntorno);

      if (!puedeEjecutar()) {
        return;
      }

      if (options.immediate) {
        void ejecutarCiclo();
      } else {
        programarSiguiente();
      }
    },

    stop() {
      if (!activo) {
        return;
      }
      activo = false;
      limpiarTimer();
      activeController?.abort();
      activeController = null;
      unsubscribeVisibility?.();
      unsubscribeVisibility = null;
      unsubscribeOnline?.();
      unsubscribeOnline = null;
    },

    triggerNow() {
      if (!activo) {
        return;
      }
      if (!env.isVisible() || !env.isOnline()) {
        return;
      }
      limpiarTimer();
      if (enEjecucion) {
        activeController?.abort();
        enEjecucion = false;
      }
      void ejecutarCiclo();
    },

    getEstado() {
      return {
        activo,
        fallosConsecutivos,
      };
    },
  };
}
