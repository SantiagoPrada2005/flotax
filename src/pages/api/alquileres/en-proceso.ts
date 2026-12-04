import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import type { AlquilerEnProcesoResponse } from '@/components/dashboard/AlquilerEnProcesoCard';
import {
  DEFAULT_TIEMPOS_ALQUILER_PROCESO,
  listarAlquileresEnProcesoD1,
  type AlquilerEnProcesoItem,
  type TiemposConfigAlquilerEnProceso,
} from '@/lib/dashboard/alquileres-proceso';
import { getDb } from '@/lib/db';
import { LOCAL_CANONICO_DEFECTO } from '@/lib/flota';

/**
 * Genera un ETag débil determinista (FNV-1a 32-bit) sobre los datos de negocio,
 * excluyendo `actualizadoEn` para habilitar respuestas `304 Not Modified`.
 */
export function generarEtagAlquileresEnProceso(
  alquileres: readonly AlquilerEnProcesoItem[],
  tiemposConfig: TiemposConfigAlquilerEnProceso
): string {
  const serializado = JSON.stringify({ alquileres, tiemposConfig });
  let hash = 0x811c9dc5;
  for (let i = 0; i < serializado.length; i += 1) {
    hash ^= serializado.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `W/"${hex}-${serializado.length.toString(16)}"`;
}

function etagsCoinciden(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const normalizar = (valor: string) =>
    valor.trim().replace(/^W\//i, '').replace(/^"+|"+$/g, '');
  const objetivo = normalizar(etag);
  return ifNoneMatch
    .split(',')
    .some((candidato) => candidato.trim() === '*' || normalizar(candidato) === objetivo);
}

export const GET: APIRoute = async ({ locals, request }) => {
  if (!locals.usuario) {
    const errorBody: AlquilerEnProcesoResponse = {
      ok: false,
      error: 'No autenticado',
    };
    return new Response(JSON.stringify(errorBody), {
      status: 401,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  }

  const localId =
    locals.usuario.localActivo?.id ?? LOCAL_CANONICO_DEFECTO.id;
  const db = env.DB ? getDb(env.DB) : undefined;
  const alquileres = await listarAlquileresEnProcesoD1(db, localId);
  const etag = generarEtagAlquileresEnProceso(
    alquileres,
    DEFAULT_TIEMPOS_ALQUILER_PROCESO
  );

  if (etagsCoinciden(request.headers.get('if-none-match'), etag)) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'private, no-cache',
      },
    });
  }

  const body: AlquilerEnProcesoResponse = {
    ok: true,
    alquileres,
    tiemposConfig: DEFAULT_TIEMPOS_ALQUILER_PROCESO,
    actualizadoEn: new Date().toISOString(),
  };

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      ETag: etag,
      'Cache-Control': 'private, no-cache',
    },
  });
};
