import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { PERMISOS, tienePermiso } from '@/lib/auth';
import {
  VIDEO_ALQUILER_MAX_BYTES,
  VIDEO_ALQUILER_MAX_SEGUNDOS,
  normalizarMimeVideo,
  registrarVideoAlquilerR2D1,
} from '@/lib/flota/video-alquiler-r2';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
} as const;

const QuerySchema = z.object({
  etapa: z.enum(['ENTREGA_SALIDA', 'DEVOLUCION_RETORNO']),
  duracion: z.coerce
    .number()
    .positive({ error: 'La duración del video es obligatoria.' })
    .max(VIDEO_ALQUILER_MAX_SEGUNDOS, {
      error: `El video no puede superar ${VIDEO_ALQUILER_MAX_SEGUNDOS} segundos.`,
    }),
  capturadoEn: z.iso.datetime({ error: 'Fecha de captura inválida.' }).optional(),
});

/**
 * Endpoint de streaming para subir un video recorrido 360° de entrega (`ENTREGA_SALIDA`)
 * o devolución (`DEVOLUCION_RETORNO`) directo a Cloudflare R2 (`BUCKET_MULTIMEDIA`)
 * sin acumular el cuerpo completo en memoria del isolate.
 */
export const POST: APIRoute = async ({ params, request, locals, url }) => {
  const usuario = locals.usuario;
  if (!usuario || !usuario.localActivo) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Autenticación operativa requerida.' }),
      { status: 401, headers: JSON_HEADERS }
    );
  }

  const sujeto = {
    rol: usuario.localActivo.rol,
    esSuperAdmin: usuario.esSuperAdmin,
    permisosConcedidos: usuario.localActivo.permisosConcedidos,
    permisosRevocados: usuario.localActivo.permisosRevocados,
  };

  const puedeOperar =
    tienePermiso(sujeto, PERMISOS.INSPECCIONES_MULTIMEDIA_SUBIR) ||
    tienePermiso(sujeto, PERMISOS.CONTRATOS_CREAR) ||
    tienePermiso(sujeto, PERMISOS.CONTRATOS_FINALIZAR);

  if (!puedeOperar) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Sin permisos para subir videos del alquiler.' }),
      { status: 403, headers: JSON_HEADERS }
    );
  }

  const codigo = params.codigo?.trim();
  if (!codigo) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Código de reserva obligatorio.' }),
      { status: 400, headers: JSON_HEADERS }
    );
  }

  if (!env.DB || !env.BUCKET_MULTIMEDIA) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Servicios de almacenamiento D1/R2 no disponibles.' }),
      { status: 503, headers: JSON_HEADERS }
    );
  }

  const queryParsed = QuerySchema.safeParse({
    etapa: url.searchParams.get('etapa'),
    duracion: url.searchParams.get('duracion'),
    capturadoEn: url.searchParams.get('capturadoEn') ?? undefined,
  });

  if (!queryParsed.success) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: queryParsed.error.issues[0]?.message ?? 'Parámetros de video inválidos.',
      }),
      { status: 400, headers: JSON_HEADERS }
    );
  }

  const mime = normalizarMimeVideo(request.headers.get('content-type'));
  if (!mime) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'Formato de video no soportado. Usa MP4, WebM o MOV.',
      }),
      { status: 415, headers: JSON_HEADERS }
    );
  }

  const rawLength = request.headers.get('content-length');
  const contentLength = rawLength ? Number.parseInt(rawLength, 10) : 0;
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Se requiere Content-Length válido.' }),
      { status: 411, headers: JSON_HEADERS }
    );
  }

  if (contentLength > VIDEO_ALQUILER_MAX_BYTES) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'El video supera el límite máximo de 80 MB. Graba en menor resolución.',
      }),
      { status: 413, headers: JSON_HEADERS }
    );
  }

  if (!request.body) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Cuerpo de video vacío.' }),
      { status: 400, headers: JSON_HEADERS }
    );
  }

  try {
    const db = getDb(env.DB);
    const video = await registrarVideoAlquilerR2D1(db, env.BUCKET_MULTIMEDIA, {
      codigo,
      localId: usuario.localActivo.id,
      usuarioId: usuario.id,
      etapaOperativa: queryParsed.data.etapa,
      mimeType: mime,
      contentLength,
      duracionSegundos: queryParsed.data.duracion,
      capturadoEnISO: queryParsed.data.capturadoEn,
      bodyStream: request.body,
    });

    return new Response(JSON.stringify({ ok: true, video }), {
      status: 201,
      headers: JSON_HEADERS,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'No fue posible guardar el video.';
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }
};
