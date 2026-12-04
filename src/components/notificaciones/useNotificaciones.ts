import { useCallback, useEffect, useRef, useState } from 'react';
import { actions } from 'astro:actions';
import type { NotificacionSelect } from '@/db/schema';
import { clienteQueryCache, createSmartPoller } from '@/lib/requests';

const CLAVE_CONTADOR = 'flotax:notificaciones:no-leidas';
const CLAVE_ULTIMO_SONDEO = 'flotax:notificaciones:ts';
const KEY_CACHE_CONTADOR = 'notificaciones:contador';
const PREFIJO_CACHE_LISTA = 'notificaciones:lista:';
const INTERVALO_SONDEO_MS = 60_000;
const THROTTLE_MONTAJE_MS = 30_000;
const TAMANO_PAGINA = 20;

export type FiltroNotificaciones = 'todas' | 'sin-leer';

interface PaginaNotificacionesCache {
  readonly items: NotificacionSelect[];
  readonly siguienteCursor: string | null;
}

function keyListaNotificaciones(filtro: FiltroNotificaciones): string {
  return `${PREFIJO_CACHE_LISTA}${filtro}`;
}

function lecturaRecienteDisponible(): boolean {
  try {
    const ultimo = Number(sessionStorage.getItem(CLAVE_ULTIMO_SONDEO));
    return Number.isFinite(ultimo) && Date.now() - ultimo < THROTTLE_MONTAJE_MS;
  } catch {
    return false;
  }
}

function persistirContadorEnSession(total: number): void {
  try {
    sessionStorage.setItem(CLAVE_CONTADOR, String(total));
    sessionStorage.setItem(CLAVE_ULTIMO_SONDEO, String(Date.now()));
  } catch {
    /* almacenamiento no disponible: se ignora */
  }
}

/**
 * Contador de no leídas para la campana y /notificaciones.
 * Comparte estado en RAM mediante `clienteQueryCache` (singleflight entre islas)
 * y usa `createSmartPoller` con pausa en segundo plano, backoff y escucha push del SW.
 */
export function useContadorNotificaciones(habilitado: boolean) {
  const [contador, setContadorEstado] = useState<number>(
    () => clienteQueryCache.get<number>(KEY_CACHE_CONTADOR) ?? 0
  );

  const setContador = useCallback((valor: number) => {
    const seguro = Math.max(0, valor);
    clienteQueryCache.set<number>(KEY_CACHE_CONTADOR, seguro);
    setContadorEstado(seguro);
    persistirContadorEnSession(seguro);
  }, []);

  const refrescar = useCallback(async (force = true): Promise<void> => {
    const total = await clienteQueryCache.fetch<number>(
      KEY_CACHE_CONTADOR,
      async () => {
        const { data, error } = await actions.notificaciones.contarNoLeidas();
        if (error || !data) {
          throw new Error('Error al consultar contador de notificaciones');
        }
        return data.total;
      },
      {
        staleTimeMs: THROTTLE_MONTAJE_MS,
        swrTimeMs: INTERVALO_SONDEO_MS,
        force,
      }
    );
    setContadorEstado(total);
    persistirContadorEnSession(total);
  }, []);

  useEffect(() => {
    if (!habilitado) return;

    const enCache = clienteQueryCache.get<number>(KEY_CACHE_CONTADOR);
    if (enCache !== undefined) {
      setContadorEstado(enCache);
    } else {
      try {
        const previo = Number(sessionStorage.getItem(CLAVE_CONTADOR));
        if (Number.isFinite(previo) && previo > 0) setContadorEstado(previo);
      } catch {
        /* almacenamiento no disponible: se ignora */
      }
    }

    const desuscribirCache = clienteQueryCache.subscribe(KEY_CACHE_CONTADOR, () => {
      const actualizado = clienteQueryCache.get<number>(KEY_CACHE_CONTADOR);
      if (actualizado !== undefined) {
        setContadorEstado(actualizado);
      }
    });

    const poller = createSmartPoller({
      intervalMs: INTERVALO_SONDEO_MS,
      maxBackoffMs: 300_000,
      minFocusRefetchMs: THROTTLE_MONTAJE_MS,
      immediate: !lecturaRecienteDisponible(),
      run: async () => {
        try {
          await refrescar(false);
          return true;
        } catch {
          return false;
        }
      },
    });
    poller.start();

    const alMensaje = (evento: MessageEvent<{ type?: string }>) => {
      if (evento.data?.type === 'flotax:notificacion-nueva') {
        clienteQueryCache.invalidate('notificaciones:');
        poller.triggerNow();
      }
    };

    navigator.serviceWorker?.addEventListener('message', alMensaje);
    return () => {
      desuscribirCache();
      poller.stop();
      navigator.serviceWorker?.removeEventListener('message', alMensaje);
    };
  }, [habilitado, refrescar]);

  const refrescarSeguro = useCallback(async () => {
    try {
      await refrescar(true);
    } catch {
      /* conserva contador actual ante fallo transitorio */
    }
  }, [refrescar]);

  return { contador, setContador, refrescar: refrescarSeguro };
}

interface OpcionesLista {
  habilitado: boolean;
  filtro: FiltroNotificaciones;
  contador: number;
  setContador: (valor: number) => void;
  refrescarContador: () => Promise<void>;
}

/** Lista paginada por cursor con caché SWR corta, marcado optimista y "deshacer" de marcar todas. */
export function useListaNotificaciones({
  habilitado,
  filtro,
  contador,
  setContador,
  refrescarContador,
}: OpcionesLista) {
  const claveFiltro = keyListaNotificaciones(filtro);
  const inicialCache = clienteQueryCache.get<PaginaNotificacionesCache>(claveFiltro);
  const [items, setItems] = useState<NotificacionSelect[]>(
    () => inicialCache?.items ?? []
  );
  const [cursor, setCursor] = useState<string | null>(
    () => inicialCache?.siguienteCursor ?? null
  );
  const [cargando, setCargando] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [error, setError] = useState(false);
  const [idsDeshacer, setIdsDeshacer] = useState<string[] | null>(null);
  const temporizadorDeshacer = useRef<number | undefined>(undefined);

  const cargar = useCallback(
    async (force = false) => {
      const clave = keyListaNotificaciones(filtro);
      if (!clienteQueryCache.get<PaginaNotificacionesCache>(clave)) {
        setCargando(true);
      }
      setError(false);
      try {
        const pagina = await clienteQueryCache.fetch<PaginaNotificacionesCache>(
          clave,
          async () => {
            const { data, error: fallo } = await actions.notificaciones.listar({
              soloNoLeidas: filtro === 'sin-leer',
              limite: TAMANO_PAGINA,
            });
            if (fallo || !data) {
              throw new Error('Error al listar notificaciones');
            }
            return {
              items: data.items,
              siguienteCursor: data.siguienteCursor,
            };
          },
          {
            staleTimeMs: 15_000,
            swrTimeMs: 45_000,
            force,
          }
        );
        setItems(pagina.items);
        setCursor(pagina.siguienteCursor);
      } catch {
        setError(true);
      } finally {
        setCargando(false);
      }
    },
    [filtro]
  );

  useEffect(() => {
    if (!habilitado) return;
    const clave = keyListaNotificaciones(filtro);
    const unsub = clienteQueryCache.subscribe(clave, () => {
      const actualizado = clienteQueryCache.get<PaginaNotificacionesCache>(clave);
      if (actualizado) {
        setItems(actualizado.items);
        setCursor(actualizado.siguienteCursor);
      }
    });
    void cargar(false);
    return unsub;
  }, [habilitado, filtro, cargar]);

  const cargarMas = useCallback(async () => {
    if (!cursor || cargandoMas) return;
    setCargandoMas(true);
    const { data } = await actions.notificaciones.listar({
      soloNoLeidas: filtro === 'sin-leer',
      limite: TAMANO_PAGINA,
      cursor,
    });
    if (data) {
      setItems((previos) => [...previos, ...data.items]);
      setCursor(data.siguienteCursor);
    }
    setCargandoMas(false);
  }, [cursor, cargandoMas, filtro]);

  const marcarLeida = useCallback(
    async (id: string) => {
      const objetivo = items.find((n) => n.id === id);
      if (!objetivo || objetivo.leidaEn) return;
      setItems((previos) => previos.map((n) => (n.id === id ? { ...n, leidaEn: new Date() } : n)));
      setContador(Math.max(0, contador - 1));
      const { error: fallo } = await actions.notificaciones.marcarLeidas({ ids: [id] });
      if (fallo) {
        clienteQueryCache.invalidate(PREFIJO_CACHE_LISTA);
        await Promise.all([cargar(true), refrescarContador()]);
      } else {
        clienteQueryCache.invalidate(PREFIJO_CACHE_LISTA);
      }
    },
    [items, contador, setContador, cargar, refrescarContador]
  );

  const marcarTodasLeidas = useCallback(async () => {
    const ahora = new Date();
    setItems((previos) => previos.map((n) => (n.leidaEn ? n : { ...n, leidaEn: ahora })));
    setContador(0);
    const { data, error: fallo } = await actions.notificaciones.marcarTodasLeidas();
    if (fallo || !data) {
      clienteQueryCache.invalidate(PREFIJO_CACHE_LISTA);
      await Promise.all([cargar(true), refrescarContador()]);
      return;
    }
    clienteQueryCache.invalidate(PREFIJO_CACHE_LISTA);
    if (data.ids.length === 0) return;
    setIdsDeshacer(data.ids);
    window.clearTimeout(temporizadorDeshacer.current);
    temporizadorDeshacer.current = window.setTimeout(() => setIdsDeshacer(null), 6000);
  }, [cargar, refrescarContador, setContador]);

  const deshacer = useCallback(async () => {
    if (!idsDeshacer) return;
    const ids = idsDeshacer;
    setIdsDeshacer(null);
    window.clearTimeout(temporizadorDeshacer.current);
    await actions.notificaciones.deshacerLeidas({ ids });
    clienteQueryCache.invalidate(PREFIJO_CACHE_LISTA);
    await Promise.all([cargar(true), refrescarContador()]);
  }, [idsDeshacer, cargar, refrescarContador]);

  const recargar = useCallback(async () => {
    await cargar(true);
  }, [cargar]);

  useEffect(() => () => window.clearTimeout(temporizadorDeshacer.current), []);

  return {
    items,
    hayMas: cursor !== null,
    cargando,
    cargandoMas,
    error,
    puedeDeshacer: idsDeshacer !== null,
    recargar,
    cargarMas,
    marcarLeida,
    marcarTodasLeidas,
    deshacer,
  };
}
