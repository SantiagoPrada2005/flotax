import type { R2Bucket } from '@cloudflare/workers-types';
import { and, eq } from 'drizzle-orm';
import type { AppDb } from '@/lib/db';
import { contratosAlquiler, multimediaVehiculo, reservas } from '@/db/schema';
import {
  construirClaveR2MultimediaVehiculo,
  resolverUrlMultimediaR2,
} from '@/lib/media/r2-vehiculo-keys';
import { subirStreamMultipartR2 } from '@/lib/media/r2-multipart-stream';

export const VIDEO_ALQUILER_MAX_BYTES = 80 * 1024 * 1024;
export const VIDEO_ALQUILER_MAX_SEGUNDOS = 90;
export const POSTER_VIDEO_MAX_BYTES = 512 * 1024;

export const VIDEO_ALQUILER_MIME_PERMITIDOS = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;
export type VideoMimePermitido = (typeof VIDEO_ALQUILER_MIME_PERMITIDOS)[number];

export interface VideoInspeccionItem {
  id: string;
  url: string;
  r2Key: string;
  posterUrl: string | null;
  etapaOperativa: 'ENTREGA_SALIDA' | 'DEVOLUCION_RETORNO';
  capturadoEnISO: string | null;
  duracionSegundos: number | null;
  tamanoBytes: number;
  mimeType: string;
}

export function normalizarMimeVideo(contentType: string | null): VideoMimePermitido | null {
  if (!contentType) return null;
  const base = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'video/mp4' || base === 'video/webm' || base === 'video/quicktime') {
    return base;
  }
  return null;
}

function extensionDesdeMimeVideo(mime: VideoMimePermitido): 'mp4' | 'webm' | 'mov' {
  if (mime === 'video/webm') return 'webm';
  if (mime === 'video/quicktime') return 'mov';
  return 'mp4';
}

export interface RegistrarVideoAlquilerParams {
  codigo: string;
  localId: string;
  usuarioId: string;
  etapaOperativa: 'ENTREGA_SALIDA' | 'DEVOLUCION_RETORNO';
  mimeType: VideoMimePermitido;
  contentLength: number;
  duracionSegundos: number;
  capturadoEnISO?: string | undefined;
  bodyStream: ReadableStream<Uint8Array>;
}

/**
 * Sube por streaming un video recorrido 360° de entrega o devolución a Cloudflare R2
 * (`BUCKET_MULTIMEDIA`) y lo registra en `multimedia_vehiculo`. Si ya existía un video
 * en esa etapa para la misma reserva, lo reemplaza limpiando los objetos previos en R2.
 */
export async function registrarVideoAlquilerR2D1(
  db: AppDb,
  bucket: R2Bucket,
  params: RegistrarVideoAlquilerParams
): Promise<VideoInspeccionItem> {
  const codigoNorm = params.codigo.trim().toUpperCase();
  const resRows = await db
    .select({
      id: reservas.id,
      codigo: reservas.codigo,
      vehiculoId: reservas.vehiculoId,
      localId: reservas.localId,
      evidenciaPurgadaEn: reservas.evidenciaPurgadaEn,
    })
    .from(reservas)
    .where(and(eq(reservas.codigo, codigoNorm), eq(reservas.localId, params.localId)))
    .limit(1);

  const resRow = resRows[0];
  if (!resRow) {
    throw new Error('Reserva no encontrada para el local activo.');
  }

  if (resRow.evidenciaPurgadaEn) {
    throw new Error('La evidencia de este alquiler ya fue purgada según retención.');
  }

  const contratoRows = await db
    .select({ id: contratosAlquiler.id })
    .from(contratosAlquiler)
    .where(eq(contratosAlquiler.reservaId, resRow.id))
    .limit(1);
  const contratoId = contratoRows[0]?.id ?? null;

  const ahora = new Date();
  const fechaParsed = params.capturadoEnISO ? new Date(params.capturadoEnISO) : ahora;
  const capturadoEn = Number.isNaN(fechaParsed.getTime()) ? ahora : fechaParsed;

  const r2Key = construirClaveR2MultimediaVehiculo({
    localId: resRow.localId,
    vehiculoId: resRow.vehiculoId,
    reservaCodigo: resRow.codigo,
    etapaOperativa: params.etapaOperativa,
    zonaEvidencia: 'VIDEO_RECORRIDO_360',
    extension: extensionDesdeMimeVideo(params.mimeType),
    timestampMs: ahora.getTime(),
  });

  const subida = await subirStreamMultipartR2(bucket, r2Key, params.bodyStream, {
    maxBytes: VIDEO_ALQUILER_MAX_BYTES,
    httpMetadata: { contentType: params.mimeType },
    customMetadata: {
      reservaCodigo: resRow.codigo,
      etapa: params.etapaOperativa,
      zona: 'VIDEO_RECORRIDO_360',
      capturadoEn: capturadoEn.toISOString(),
    },
  });

  const tamanoReal = subida.tamanoBytes;

  // Buscar video previo de la misma reserva y etapa para reemplazarlo limpiamente
  const previos = await db
    .select({
      id: multimediaVehiculo.id,
      r2Key: multimediaVehiculo.r2Key,
      posterR2Key: multimediaVehiculo.posterR2Key,
    })
    .from(multimediaVehiculo)
    .where(
      and(
        eq(multimediaVehiculo.reservaId, resRow.id),
        eq(multimediaVehiculo.etapaOperativa, params.etapaOperativa),
        eq(multimediaVehiculo.tipoMedio, 'VIDEO')
      )
    );

  const prefijo = params.etapaOperativa === 'ENTREGA_SALIDA' ? 'vid-ent' : 'vid-dev';
  const mediaId = `${prefijo}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  await db.insert(multimediaVehiculo).values({
    id: mediaId,
    localId: resRow.localId,
    vehiculoId: resRow.vehiculoId,
    reservaId: resRow.id,
    contratoId,
    tipoMedio: 'VIDEO',
    etapaOperativa: params.etapaOperativa,
    zonaEvidencia: 'VIDEO_RECORRIDO_360',
    esPortadaCatalogo: false,
    ordenVisual: 0,
    r2Key,
    posterR2Key: null,
    mimeType: params.mimeType,
    tamanoBytes: tamanoReal,
    duracionSegundos: params.duracionSegundos,
    observacion: 'Video recorrido 360°',
    subidoPorId: params.usuarioId,
    capturadoEn,
    creadoEn: ahora,
  });

  // Limpiar registros y objetos R2 anteriores
  if (previos.length > 0) {
    const keysABorrar: string[] = [];
    for (const prev of previos) {
      if (prev.r2Key) keysABorrar.push(prev.r2Key);
      if (prev.posterR2Key) keysABorrar.push(prev.posterR2Key);
      await db.delete(multimediaVehiculo).where(eq(multimediaVehiculo.id, prev.id));
    }
    if (keysABorrar.length > 0) {
      await bucket.delete(keysABorrar).catch(() => {});
    }
  }

  return {
    id: mediaId,
    url: resolverUrlMultimediaR2(r2Key),
    r2Key,
    posterUrl: null,
    etapaOperativa: params.etapaOperativa,
    capturadoEnISO: capturadoEn.toISOString(),
    duracionSegundos: params.duracionSegundos,
    tamanoBytes: tamanoReal,
    mimeType: params.mimeType,
  };
}

/**
 * Sube una miniatura WebP (`poster_r2_key`) para un video ya registrado en `multimedia_vehiculo`.
 */
export async function registrarPosterVideoAlquilerR2D1(
  db: AppDb,
  bucket: R2Bucket,
  params: {
    codigo: string;
    videoId: string;
    localId: string;
    bytes: ArrayBuffer;
  }
): Promise<{ posterUrl: string }> {
  const codigoNorm = params.codigo.trim().toUpperCase();
  const rows = await db
    .select({
      id: multimediaVehiculo.id,
      vehiculoId: multimediaVehiculo.vehiculoId,
      localId: multimediaVehiculo.localId,
      etapaOperativa: multimediaVehiculo.etapaOperativa,
      posterR2Key: multimediaVehiculo.posterR2Key,
      reservaCodigo: reservas.codigo,
    })
    .from(multimediaVehiculo)
    .innerJoin(reservas, eq(multimediaVehiculo.reservaId, reservas.id))
    .where(
      and(
        eq(multimediaVehiculo.id, params.videoId),
        eq(multimediaVehiculo.localId, params.localId),
        eq(multimediaVehiculo.tipoMedio, 'VIDEO'),
        eq(reservas.codigo, codigoNorm)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new Error('Video de evidencia no encontrado.');
  }

  const posterR2Key = construirClaveR2MultimediaVehiculo({
    localId: row.localId,
    vehiculoId: row.vehiculoId,
    reservaCodigo: row.reservaCodigo,
    etapaOperativa: row.etapaOperativa,
    zonaEvidencia: 'VIDEO_RECORRIDO_360',
    extension: 'webp',
    esPosterVideo: true,
    timestampMs: Date.now(),
  });

  await bucket.put(posterR2Key, params.bytes, {
    httpMetadata: { contentType: 'image/webp' },
  });

  await db
    .update(multimediaVehiculo)
    .set({ posterR2Key })
    .where(eq(multimediaVehiculo.id, row.id));

  if (row.posterR2Key) {
    await bucket.delete(row.posterR2Key).catch(() => {});
  }

  return {
    posterUrl: resolverUrlMultimediaR2(posterR2Key),
  };
}
