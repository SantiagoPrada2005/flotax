/**
 * Caché LRU en memoria RAM con deduplicación singleflight, revalidación SWR
 * y suscripciones reactivas agnósticas de árbol React para islas Astro.
 *
 * No usa dependencias externas ni APIs del DOM: 100 % verificable en `node:test`.
 */

export interface OpcionesQueryFetch {
  readonly staleTimeMs?: number | undefined;
  readonly swrTimeMs?: number | undefined;
  readonly force?: boolean | undefined;
}

interface EntradaCache<T> {
  readonly valor: T;
  readonly guardadoEn: number;
}

const DEFAULT_MAX_ENTRADAS = 64;
const DEFAULT_STALE_TIME_MS = 30_000;

export class QueryCache {
  private readonly maxEntradas: number;
  private readonly nowFn: () => number;
  private readonly entradas = new Map<string, EntradaCache<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly listeners = new Map<string, Set<() => void>>();

  constructor(maxEntradas: number = DEFAULT_MAX_ENTRADAS, nowFn: () => number = Date.now) {
    this.maxEntradas = Math.max(1, maxEntradas);
    this.nowFn = nowFn;
  }

  get size(): number {
    return this.entradas.size;
  }

  inFlightCount(): number {
    return this.inFlight.size;
  }

  get<T>(clave: string): T | undefined {
    const entrada = this.entradas.get(clave);
    if (!entrada) {
      return undefined;
    }
    return entrada.valor as T;
  }

  set<T>(clave: string, valor: T): void {
    this.guardarEntrada(clave, valor, this.nowFn());
    this.notificar([clave]);
  }

  subscribe(clave: string, listener: () => void): () => void {
    let conjunto = this.listeners.get(clave);
    if (!conjunto) {
      conjunto = new Set();
      this.listeners.set(clave, conjunto);
    }
    conjunto.add(listener);

    return () => {
      const actual = this.listeners.get(clave);
      if (!actual) return;
      actual.delete(listener);
      if (actual.size === 0) {
        this.listeners.delete(clave);
      }
    };
  }

  invalidate(claveOPrefijo?: string): void {
    if (!claveOPrefijo) {
      if (this.entradas.size === 0 && this.listeners.size === 0) {
        return;
      }
      const claves = Array.from(
        new Set([...this.entradas.keys(), ...this.listeners.keys()])
      );
      this.entradas.clear();
      this.notificar(claves);
      return;
    }

    if (claveOPrefijo.endsWith(':') || claveOPrefijo.endsWith('*')) {
      const prefijo = claveOPrefijo.endsWith('*')
        ? claveOPrefijo.slice(0, -1)
        : claveOPrefijo;
      const afectadas: string[] = [];

      for (const clave of Array.from(this.entradas.keys())) {
        if (clave.startsWith(prefijo)) {
          this.entradas.delete(clave);
          afectadas.push(clave);
        }
      }
      for (const claveListener of this.listeners.keys()) {
        if (claveListener.startsWith(prefijo) && !afectadas.includes(claveListener)) {
          afectadas.push(claveListener);
        }
      }
      this.notificar(afectadas);
      return;
    }

    this.entradas.delete(claveOPrefijo);
    this.notificar([claveOPrefijo]);
  }

  async fetch<T>(
    clave: string,
    fetcher: () => Promise<T>,
    opciones?: OpcionesQueryFetch
  ): Promise<T> {
    const staleTimeMs = Math.max(0, opciones?.staleTimeMs ?? DEFAULT_STALE_TIME_MS);
    const swrTimeMs = Math.max(staleTimeMs, opciones?.swrTimeMs ?? staleTimeMs);
    const ahora = this.nowFn();

    if (!opciones?.force) {
      const existente = this.entradas.get(clave);
      if (existente) {
        const edad = ahora - existente.guardadoEn;
        if (edad <= staleTimeMs) {
          this.promoverLru(clave, existente);
          return existente.valor as T;
        }
        if (edad <= swrTimeMs) {
          this.promoverLru(clave, existente);
          this.dispararRevalidacionFondo(clave, fetcher);
          return existente.valor as T;
        }
      }
    }

    return this.ejecutarSingleflight(clave, fetcher);
  }

  private dispararRevalidacionFondo<T>(
    clave: string,
    fetcher: () => Promise<T>
  ): void {
    void this.ejecutarSingleflight(clave, fetcher).catch(() => {
      // En modo SWR, un fallo en segundo plano conserva el snapshot previo sin propagar rechazo
    });
  }

  private ejecutarSingleflight<T>(
    clave: string,
    fetcher: () => Promise<T>
  ): Promise<T> {
    const activa = this.inFlight.get(clave);
    if (activa) {
      return activa as Promise<T>;
    }

    let promesaRef: Promise<T> | null = null;
    const promesa = (async () => {
      try {
        const valor = await fetcher();
        this.guardarEntrada(clave, valor, this.nowFn());
        this.notificar([clave]);
        return valor;
      } finally {
        if (promesaRef !== null && this.inFlight.get(clave) === promesaRef) {
          this.inFlight.delete(clave);
        }
      }
    })();

    promesaRef = promesa;
    this.inFlight.set(clave, promesa);
    return promesa;
  }

  private promoverLru(clave: string, entrada: EntradaCache<unknown>): void {
    this.entradas.delete(clave);
    this.entradas.set(clave, entrada);
  }

  private guardarEntrada<T>(clave: string, valor: T, guardadoEn: number): void {
    if (this.entradas.has(clave)) {
      this.entradas.delete(clave);
    }
    this.entradas.set(clave, { valor, guardadoEn });

    while (this.entradas.size > this.maxEntradas) {
      const masAntigua = this.entradas.keys().next().value;
      if (masAntigua === undefined) {
        break;
      }
      this.entradas.delete(masAntigua);
    }
  }

  private notificar(claves: readonly string[]): void {
    for (const clave of claves) {
      const conjunto = this.listeners.get(clave);
      if (!conjunto) continue;
      for (const listener of Array.from(conjunto)) {
        listener();
      }
    }
  }
}

export const clienteQueryCache = new QueryCache(64);
