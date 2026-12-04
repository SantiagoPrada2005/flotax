import type { R2Bucket } from '@cloudflare/workers-types';
import { and, eq } from 'drizzle-orm';
import type { AppDb } from '@/lib/db';
import { contratosAlquiler, multimediaVehiculo, reservas } from '@/db/schema';
import {
  construirClaveR2MultimediaVehiculo,
  resolverUrlMultimediaR2,
} from '@/lib/media/r2-vehiculo-keys';
import { subirStreamMultipartR2 } from '@/lib/media/r2-multipart-stream';
import {
  POSTER_VIDEO_MAX_BYTES,
  VIDEO_EVIDENCIA_MAX_BYTES,
  extensionPorMimeVideo,
  type EtapaVideoEvidencia,
  type MimeVideoEvidencia,
  type VideoEvidenciaItem,
} from '@/lib/media/video-evidencia-contrato';
import { ErrorCicloAlquiler } from './errores';

export interface RegistrarVideoAlquilerParams {
  codigo: string;
  localId: string;
  usuarioId: string;
  etapaOperativa: EtapaVideoEvidencia;
  mimeType: MimeVideoEvidencia;
  duracionSegundos: number;
  capturadoEnISO?: string | undefined;
  stream: ReadableStream<Uint8Array>;
}

async function resolverReservaDelLocal(db: AppDb, codigo: string, localId: string) {
  const rows = await db
    .select({
      id: reservas.id,
      codigo: reservas.codigo,
      vehiculoId: reservas.vehiculoId,
      localId: reservas.localId,
      estado: reservas.estado,
      evidenciaPurgadaEn: reservas.evidenciaPurgadaEn,
    })
    .from(reservas)
    .where(and(eq(reservas.codigo, codigo.trim().toUpperCase()), eq(reservas.localId, localId)))
    .limit(1);
  return rows[0];
}

/**
 * Registra (o reemplaza) el video recorrido 360° de una etapa del alquiler:
 * sube el flujo a R2 por multipart, inserta la fila en `multimedia_vehiculo` y,
 * si existía un video previo en la misma etapa, elimina el objeto anterior y su miniatura.
 */
export async function registrarVideoAlquilerR2D1(
  db: AppDb,
  bucket: R2Bucket,
  params: RegistrarVideoAlquilerParams
): Promise<VideoEvidenciaItem> {
  const reserva = await resolverReservaDelLocal(db, params.codigo, params.localId);
  if (!reserva) {
    throw new ErrorCicloAlquiler('NOT_FOUND', 'Alquiler no encontrado en el local activo.');
  }
  if (reserva.evidenciaPurgadaEn) {
    throw new ErrorCicloAlquiler(
      'CONFLICT',
      'La evidencia de este alquiler ya fue depurada; no se pueden agregar videos.'
    );
  }

  const fechaParsed = params.capturadoEnISO ? new Date(params.capturadoEnISO) : new Date();
  const capturadoEn = Number.isNaN(fechaParsed.getTime()) ? new Date() : fechaParsed;
  const ahora = new Date();

  const r2Key = construirClaveR2MultimediaVehiculo({
    localId: reserva.localId,
    vehiculoId: reserva.vehiculoId,
    reservaCodigo: reserva.codigo,
    etapaOperativa: params.etapaOperativa,
    zonaEvidencia: 'VIDEO_RECORRIDO_360',
    extension: extensionPorMimeVideo(params.mimeType),
    timestampMs: ahora.getTime(),
  });

  const subida = await subirStreamMultipartR2(bucket, r2Key, params.stream, {
    maxBytes: VIDEO_EVIDENCIA_MAX_BYTES,
    httpMetadata: { contentType: params.mimeType },
    customMetadata: {
      reservaCodigo: reserva.codigo,
      etapa: params.etapaOperativa,
      zona: 'VIDEO_RECORRIDO_360',
      capturadoEn: capturadoEn.toISOString(),
    },
  });

  const previos = await db
    .select({
      id: multimediaVehiculo.id,
      r2Key: multimediaVehiculo.r2Key,
      posterR2Key: multimediaVehiculo.posterR2Key,
    })
    .from(multimediaVehiculo)
    .where(
      and(
        eq(multimediaVehiculo.reservaId, reserva.id),
        eq(multimediaVehiculo.etapaOperativa, params.etapaOperativa),
        eq(multimediaVehiculo.tipoMedio, 'VIDEO')
      )
    );

  const contratoRows = await db
    .select({ id: contratosAlquiler.id })
    .from(contratosAlquiler)
    .where(eq(contratosAlquiler.reservaId, reserva.id))
    .limit(1);

  const prefijo = params.etapaOperativa === 'ENTREGA_SALIDA' ? 'vid-ent' : 'vid-dev';
  const mediaId = `${prefijo}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  try {
    await db.insert(multimediaVehiculo).values({
      id: mediaId,
      localId: reserva.localId,
      vehiculoId: reserva.vehiculoId,
      reservaId: reserva.id,
      contratoId: contratoRows[0]?.id ?? null,
      tipoMedio: 'VIDEO',
      etapaOperativa: params.etapaOperativa,
      zonaEvidencia: 'VIDEO_RECORRIDO_360',
      esPortadaCatalogo: false,
      ordenVisual: 0,
      r2Key,
      mimeType: params.mimeType,
      tamanoBytes: subida.tamanoBytes,
      duracionSegundos: params.duracionSegundos,
      subidoPorId: params.usuarioId,
      capturadoEn,
      creadoEn: ahora,
    });
  } catch (error) {
    await bucket.delete(r2Key);
    throw error;
  }

  if (previos.length > 0) {
    const keysPrevias: string[] = [];
    for (const p of previos) {
      keysPrevias.push(p.r2Key);
      if (p.posterR2Key) keysPrevias.push(p.posterR2Key);
      await db.delete(multimediaVehiculo).where(eq(multimediaVehiculo.id, p.id));
    }
    await bucket.delete(keysPrevias);
  }

  return {
    id: mediaId,
    url: resolverUrlMultimediaR2(r2Key),
    posterUrl: null,
    etapaOperativa: params.etapaOperativa,
    mimeType: params.mimeType,
    duracionSegundos: params.duracionSegundos,
    tamanoBytes: subida.tamanoBytes,
    capturadoEnISO: capturadoEn.toISOString(),
  };
}

/**
 * Guarda la miniatura WebP (poster) de un video de evidencia ya registrado.
 */
export async function registrarPosterVideoAlquilerR2D1(
  db: AppDb,
  bucket: R2Bucket,
  params: { codigo: string; localId: string; videoId: string; bytes: ArrayBuffer }
): Promise<{ posterUrl: string }> {
  if (params.bytes.byteLength === 0 || params.bytes.byteLength > POSTER_VIDEO_MAX_BYTES) {
    throw new ErrorCicloAlquiler('BAD_REQUEST', 'La miniatura del video no es válida.');
  }

  const reserva = await resolverReservaDelLocal(db, params.codigo, params.localId);
  if (!reserva) {
    throw new ErrorCicloAlquiler('NOT_FOUND', 'Alquiler no encontrado en el local activo.');
  }

  const [video] = await db
    .select({
      id: multimediaVehiculo.id,
      etapaOperativa: multimediaVehiculo.etapaOperativa,
      posterR2Key: multimediaVehiculo.posterR2Key,
    })
    .from(multimediaVehiculo)
    .where(
      and(
        eq(multimediaVehiculo.id, params.videoId),
        eq(multimediaVehiculo.reservaId, reserva.id),
        eq(multimediaVehiculo.tipoMedio, 'VIDEO')
      )
    )
    .limit(1);

  if (!video) {
    throw new ErrorCicloAlquiler('NOT_FOUND', 'Video no encontrado para este alquiler.');
  }

  const posterKey = construirClaveR2MultimediaVehiculo({
    localId: reserva.localId,
    vehiculoId: reserva.vehiculoId,
    reservaCodigo: reserva.codigo,
    etapaOperativa: video.etapaOperativa,
    zonaEvidencia: 'VIDEO_RECORRIDO_360',
    extension: 'webp',
    esPosterVideo: true,
  });

  await bucket.put(posterKey, params.bytes, {
    httpMetadata: { contentType: 'image/webp' },
  });

  await db
    .update(multimediaVehiculo)
    .set({ posterR2Key: posterKey })
    .where(eq(multimediaVehiculo.id, video.id));

  if (video.posterR2Key && video.posterR2Key !== posterKey) {
    await bucket.delete(video.posterR2Key);
  }

  return { posterUrl: resolverUrlMultimediaR2(posterKey) };
}
