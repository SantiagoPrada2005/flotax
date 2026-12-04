import type { AppDb } from '@/lib/db';
import { evaluacionesEntregaCliente } from '@/db/schema';
import { eq, sql } from 'drizzle-orm';

export interface ResumenCalificacionSeo {
  ratingValue: number;
  reviewCount: number;
}

function normalizarResumen(
  promedioRaw: unknown,
  conteoRaw: unknown
): ResumenCalificacionSeo | null {
  const reviewCount = Number(conteoRaw ?? 0);
  const promedio = Number(promedioRaw ?? 0);
  if (!Number.isFinite(reviewCount) || reviewCount <= 0) {
    return null;
  }
  if (!Number.isFinite(promedio) || promedio <= 0) {
    return null;
  }
  const ratingValue = Math.min(5, Math.max(1, Math.round(promedio * 10) / 10));
  return {
    ratingValue,
    reviewCount: Math.trunc(reviewCount),
  };
}

/**
 * Obtiene el promedio y cantidad real de evaluaciones de clientes en D1 para un vehículo.
 * Retorna `null` si no existen evaluaciones reales, evitando datos estructurados fabricados.
 */
export async function obtenerResumenCalificacionesVehiculoD1(
  db?: AppDb,
  vehiculoId?: string
): Promise<ResumenCalificacionSeo | null> {
  if (!db || !vehiculoId) {
    return null;
  }
  try {
    const filas = await db
      .select({
        promedio: sql<number>`avg(${evaluacionesEntregaCliente.puntajeNumerico})`,
        total: sql<number>`count(*)`,
      })
      .from(evaluacionesEntregaCliente)
      .where(eq(evaluacionesEntregaCliente.vehiculoId, vehiculoId))
      .limit(1);

    const fila = filas[0];
    return fila ? normalizarResumen(fila.promedio, fila.total) : null;
  } catch {
    return null;
  }
}

/**
 * Obtiene el promedio y cantidad real de evaluaciones de clientes en D1 para un local/patio.
 * Retorna `null` si aún no existen evaluaciones reales.
 */
export async function obtenerResumenCalificacionesLocalD1(
  db?: AppDb,
  localId?: string
): Promise<ResumenCalificacionSeo | null> {
  if (!db || !localId) {
    return null;
  }
  try {
    const filas = await db
      .select({
        promedio: sql<number>`avg(${evaluacionesEntregaCliente.puntajeNumerico})`,
        total: sql<number>`count(*)`,
      })
      .from(evaluacionesEntregaCliente)
      .where(eq(evaluacionesEntregaCliente.localId, localId))
      .limit(1);

    const fila = filas[0];
    return fila ? normalizarResumen(fila.promedio, fila.total) : null;
  } catch {
    return null;
  }
}
