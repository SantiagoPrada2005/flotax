import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '@/lib/db';
import { PERMISOS, tienePermiso } from '@/lib/auth';
import {
  POSTER_VIDEO_MAX_BYTES,
  registrarPosterVideoAlquilerR2D1,
} from '@/lib/flota/video-alquiler-r2';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
} as const;

/**
 * Sube la miniatura WebP (`poster_r2_key`) de un video de evidencia previamente guardado.
 */
export const PUT: APIRoute = async ({ params, request, locals }) => {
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
      JSON.stringify({ ok: false, error: 'Sin permisos para actualizar miniaturas.' }),
      { status: 403, headers: JSON_HEADERS }
    );
  }

  const codigo = params.codigo?.trim();
  const videoId = params.id?.trim();
  if (!codigo || !videoId) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Código de reserva y ID de video obligatorios.' }),
      { status: 400, headers: JSON_HEADERS }
    );
  }

  if (!env.DB || !env.BUCKET_MULTIMEDIA) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Servicios de almacenamiento D1/R2 no disponibles.' }),
      { status: 503, headers: JSON_HEADERS }
    );
  }

  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (contentType !== 'image/webp') {
    return new Response(
      JSON.stringify({ ok: false, error: 'La miniatura debe ser image/webp.' }),
      { status: 415, headers: JSON_HEADERS }
    );
  }

  const rawLength = request.headers.get('content-length');
  const contentLength = rawLength ? Number.parseInt(rawLength, 10) : 0;
  if (contentLength > POSTER_VIDEO_MAX_BYTES) {
    return new Response(
      JSON.stringify({ ok: false, error: 'La miniatura excede el límite de 512 KB.' }),
      { status: 413, headers: JSON_HEADERS }
    );
  }

  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > POSTER_VIDEO_MAX_BYTES) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Tamaño de miniatura inválido.' }),
        { status: 400, headers: JSON_HEADERS }
      );
    }

    const db = getDb(env.DB);
    const res = await registrarPosterVideoAlquilerR2D1(db, env.BUCKET_MULTIMEDIA, {
      codigo,
      videoId,
      localId: usuario.localActivo.id,
      bytes,
    });

    return new Response(JSON.stringify({ ok: true, ...res }), {
      status: 200,
      headers: JSON_HEADERS,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'No fue posible guardar la miniatura.';
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }
};
