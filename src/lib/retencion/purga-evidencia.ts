import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { and, desc, inArray, isNull } from 'drizzle-orm';
import { getDb, type AppDb } from '@/lib/db';
import { getLogger, type LoggerEnvContext } from '@/lib/logger';
import {
  casosDisputaAlquiler,
  multimediaVehiculo,
  politicasLocal,
  reservas,
} from '@/db/schema';

export const ETAPAS_EVIDENCIA_PURGABLE = [
  'ENTREGA_SALIDA',
  'DEVOLUCION_RETORNO',
  'REPORTE_EN_RUTA',
] as const;

export const ESTADOS_RESERVA_PURGABLES = [
  'COMPLETADA',
  'CANCELADA',
  'RECHAZADA',
] as const;

export const DIAS_RETENCION_DEFECTO = 90;
const MS_POR_DIA = 86_400_000;

export interface EnvRetencionEvidencia extends LoggerEnvContext {
  DB?: D1Database | undefined;
  BUCKET_MULTIMEDIA?: R2Bucket | undefined;
  RETENCION_MODO?: string | undefined;
}

export interface EvaluacionCandidataPurgaInput {
  estado: string;
  evidenciaPurgadaEn: Date | null;
  fechaCierreMs: number;
  ultimoCasoCerradoMs: number | null;
  tieneCasoAbierto: boolean;
  diasRetencion: number;
  ahoraMs: number;
}

export interface EvaluacionCandidataPurgaResultado {
  elegible: boolean;
  fechaReferenciaMs: number;
  fechaPurgaEstimadaMs: number;
}

/**
 * Función pura que evalúa si una reserva es elegible para purga de evidencia multimedia.
 * - Excluye reservas con caso de disputa ABIERTO.
 * - Excluye reservas ya purgadas o en estados activos.
 * - Reinicia el reloj de retención si hubo un caso cerrado después del cierre comercial.
 */
export function evaluarCandidataPurga(
  input: EvaluacionCandidataPurgaInput
): EvaluacionCandidataPurgaResultado {
  const fechaReferenciaMs = Math.max(
    input.fechaCierreMs,
    input.ultimoCasoCerradoMs ?? 0
  );
  const dias = Math.max(1, input.diasRetencion);
  const fechaPurgaEstimadaMs = fechaReferenciaMs + dias * MS_POR_DIA;

  const estadoValido =
    input.estado === 'COMPLETADA' ||
    input.estado === 'CANCELADA' ||
    input.estado === 'RECHAZADA';

  const elegible =
    estadoValido &&
    input.evidenciaPurgadaEn === null &&
    !input.tieneCasoAbierto &&
    fechaPurgaEstimadaMs < input.ahoraMs;

  return {
    elegible,
    fechaReferenciaMs,
    fechaPurgaEstimadaMs,
  };
}

export function resolverFechaCierreMs(reserva: {
  fechaDevolucionReal: string | null;
  canceladoEn: Date | null;
  actualizadoEn: Date;
}): number {
  if (reserva.fechaDevolucionReal) {
    const parsed = Date.parse(`${reserva.fechaDevolucionReal}T23:59:59Z`);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (reserva.canceladoEn) {
    return reserva.canceladoEn.getTime();
  }
  return reserva.actualizadoEn.getTime();
}

export interface ResumenPurgaEvidencia {
  modo: 'simulacion' | 'real';
  evaluadas: number;
  elegibles: number;
  reservasPurgadas: number;
  objetosR2Eliminados: number;
  registrosMultimediaEliminados: number;
}

export async function ejecutarPurgaEvidenciaD1(
  db: AppDb,
  bucket: R2Bucket | undefined,
  opts: {
    modo: 'simulacion' | 'real';
    lote?: number | undefined;
    ahora?: Date | undefined;
  }
): Promise<ResumenPurgaEvidencia> {
  const ahora = opts.ahora ?? new Date();
  const ahoraMs = ahora.getTime();
  const lote = Math.max(1, Math.min(100, opts.lote ?? 25));

  // 1. Cargar días de retención por local
  const politicas = await db
    .select({
      localId: politicasLocal.localId,
      diasRetencionEvidencia: politicasLocal.diasRetencionEvidencia,
    })
    .from(politicasLocal);

  const retencionPorLocal = new Map<string, number>();
  for (const p of politicas) {
    retencionPorLocal.set(p.localId, p.diasRetencionEvidencia);
  }

  // 2. Cargar reservas cerradas sin purga previa
  const candidatas = await db
    .select({
      id: reservas.id,
      codigo: reservas.codigo,
      localId: reservas.localId,
      estado: reservas.estado,
      fechaDevolucionReal: reservas.fechaDevolucionReal,
      canceladoEn: reservas.canceladoEn,
      actualizadoEn: reservas.actualizadoEn,
      evidenciaPurgadaEn: reservas.evidenciaPurgadaEn,
    })
    .from(reservas)
    .where(
      and(
        inArray(reservas.estado, [...ESTADOS_RESERVA_PURGABLES]),
        isNull(reservas.evidenciaPurgadaEn)
      )
    )
    .limit(500);

  if (candidatas.length === 0) {
    return {
      modo: opts.modo,
      evaluadas: 0,
      elegibles: 0,
      reservasPurgadas: 0,
      objetosR2Eliminados: 0,
      registrosMultimediaEliminados: 0,
    };
  }

  const candidataIds = candidatas.map((c) => c.id);

  // 3. Consultar casos de disputa asociados (abiertos y último cerrado)
  const casosRelacionados = await db
    .select({
      reservaId: casosDisputaAlquiler.reservaId,
      estado: casosDisputaAlquiler.estado,
      cerradoEn: casosDisputaAlquiler.cerradoEn,
    })
    .from(casosDisputaAlquiler)
    .where(inArray(casosDisputaAlquiler.reservaId, candidataIds))
    .orderBy(desc(casosDisputaAlquiler.cerradoEn));

  const tieneAbiertoSet = new Set<string>();
  const ultimoCerradoMap = new Map<string, number>();

  for (const caso of casosRelacionados) {
    if (caso.estado === 'ABIERTO') {
      tieneAbiertoSet.add(caso.reservaId);
    } else if (caso.estado === 'CERRADO' && caso.cerradoEn) {
      const prev = ultimoCerradoMap.get(caso.reservaId) ?? 0;
      const ms = caso.cerradoEn.getTime();
      if (ms > prev) ultimoCerradoMap.set(caso.reservaId, ms);
    }
  }

  const elegibles = candidatas.filter((c) => {
    const diasRetencion =
      retencionPorLocal.get(c.localId) ?? DIAS_RETENCION_DEFECTO;
    const res = evaluarCandidataPurga({
      estado: c.estado,
      evidenciaPurgadaEn: c.evidenciaPurgadaEn,
      fechaCierreMs: resolverFechaCierreMs(c),
      ultimoCasoCerradoMs: ultimoCerradoMap.get(c.id) ?? null,
      tieneCasoAbierto: tieneAbiertoSet.has(c.id),
      diasRetencion,
      ahoraMs,
    });
    return res.elegible;
  });

  const seleccionadas = elegibles.slice(0, lote);
  if (seleccionadas.length === 0) {
    return {
      modo: opts.modo,
      evaluadas: candidatas.length,
      elegibles: 0,
      reservasPurgadas: 0,
      objetosR2Eliminados: 0,
      registrosMultimediaEliminados: 0,
    };
  }

  const seleccionadasIds = seleccionadas.map((r) => r.id);

  // 4. Obtener multimedia purgable (solo entrega, devolución y reporte en ruta)
  const medios = await db
    .select({
      id: multimediaVehiculo.id,
      reservaId: multimediaVehiculo.reservaId,
      r2Key: multimediaVehiculo.r2Key,
      posterR2Key: multimediaVehiculo.posterR2Key,
    })
    .from(multimediaVehiculo)
    .where(
      and(
        inArray(multimediaVehiculo.reservaId, seleccionadasIds),
        inArray(multimediaVehiculo.etapaOperativa, [...ETAPAS_EVIDENCIA_PURGABLE])
      )
    );

  const keysR2: string[] = [];
  for (const m of medios) {
    if (m.r2Key) keysR2.push(m.r2Key);
    if (m.posterR2Key) keysR2.push(m.posterR2Key);
  }

  if (opts.modo === 'simulacion') {
    return {
      modo: 'simulacion',
      evaluadas: candidatas.length,
      elegibles: elegibles.length,
      reservasPurgadas: seleccionadas.length,
      objetosR2Eliminados: keysR2.length,
      registrosMultimediaEliminados: medios.length,
    };
  }

  // 5. Modo real: primero eliminar de R2 en chunks de 1000, luego D1
  if (bucket && keysR2.length > 0) {
    for (let i = 0; i < keysR2.length; i += 1000) {
      const chunk = keysR2.slice(i, i + 1000);
      await bucket.delete(chunk);
    }
  }

  if (medios.length > 0) {
    const medioIds = medios.map((m) => m.id);
    for (let i = 0; i < medioIds.length; i += 100) {
      const chunk = medioIds.slice(i, i + 100);
      await db.delete(multimediaVehiculo).where(inArray(multimediaVehiculo.id, chunk));
    }
  }

  await db
    .update(reservas)
    .set({
      evidenciaPurgadaEn: ahora,
      actualizadoEn: ahora,
    })
    .where(inArray(reservas.id, seleccionadasIds));

  return {
    modo: 'real',
    evaluadas: candidatas.length,
    elegibles: elegibles.length,
    reservasPurgadas: seleccionadas.length,
    objetosR2Eliminados: keysR2.length,
    registrosMultimediaEliminados: medios.length,
  };
}

/**
 * Punto de entrada para el Cron Trigger diario de Cloudflare Workers.
 */
export async function ejecutarPurgaEvidencia(
  env: EnvRetencionEvidencia,
  opts?: { modo?: 'simulacion' | 'real' | undefined; lote?: number | undefined }
): Promise<ResumenPurgaEvidencia | null> {
  const logger = getLogger(env, {
    modulo: 'retencion.purga_evidencia',
  });

  if (!env.DB) {
    logger.warn('Purga de evidencia omitida: binding DB no disponible.');
    return null;
  }

  const modo: 'simulacion' | 'real' =
    opts?.modo ?? (env.RETENCION_MODO === 'real' ? 'real' : 'simulacion');

  try {
    const db = getDb(env.DB);
    const resumen = await ejecutarPurgaEvidenciaD1(db, env.BUCKET_MULTIMEDIA, {
      modo,
      lote: opts?.lote ?? 25,
    });

    logger.info('Ejecución diaria de retención de evidencia finalizada.', {
      ...resumen,
    });

    return resumen;
  } catch (error) {
    await logger.error('Error ejecutando purga diaria de evidencia.', error, {
      modo,
    });
    return null;
  }
}
