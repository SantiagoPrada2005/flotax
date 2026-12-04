import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';

const CACHE_CONTROL_PUBLICO =
  'public, max-age=2592000, s-maxage=31536000, stale-while-revalidate=604800';
const CACHE_CONTROL_PRIVADO = 'private, max-age=3600';

interface CacheStorageConDefault extends CacheStorage {
  readonly default?: Cache;
}

function obtenerCachePerimetral(): Cache | null {
  if (typeof caches === 'undefined') {
    return null;
  }
  const storage: CacheStorageConDefault = caches;
  return storage.default ?? null;
}

function aStreamWeb(
  stream: import('@cloudflare/workers-types').ReadableStream<Uint8Array>
): ReadableStream<Uint8Array> {
  const reader = stream.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await reader.read();
      if (chunk.done) {
        controller.close();
        return;
      }
      if (chunk.value instanceof Uint8Array) {
        controller.enqueue(chunk.value);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason);
    },
  });
}
function esMultimediaPublicaCatalogo(keyNormalizada: string): boolean {
  return keyNormalizada.startsWith('vehiculos/');
}

function etagsCoinciden(ifNoneMatch: string | null, etag: string | null): boolean {
  if (!ifNoneMatch || !etag) {
    return false;
  }
  const normalizar = (valor: string): string =>
    valor.trim().replace(/^W\//i, '').replace(/^"+|"+$/g, '');
  const etagObjetivo = normalizar(etag);
  return ifNoneMatch
    .split(',')
    .some((candidato) => candidato.trim() === '*' || normalizar(candidato) === etagObjetivo);
}

/**
 * Parseador seguro de cabecera HTTP `Range: bytes=start-end` para streaming de video en WebKit/iOS.
 */
function parseRangeHeader(
  rangeHeader: string | null
): { offset: number; length?: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) {
    return null;
  }
  const spec = rangeHeader.slice('bytes='.length).split(',')[0]?.trim();
  if (!spec) return null;

  const [startStr, endStr] = spec.split('-');
  const start = startStr ? Number.parseInt(startStr, 10) : Number.NaN;
  const end = endStr ? Number.parseInt(endStr, 10) : Number.NaN;

  if (Number.isNaN(start) || start < 0) {
    return null;
  }

  if (!Number.isNaN(end) && end >= start) {
    return { offset: start, length: end - start + 1 };
  }

  return { offset: start };
}

/**
 * Endpoint de entrega perimetral de objetos multimedia almacenados en Cloudflare R2 (BUCKET_MULTIMEDIA).
 * Soporta imágenes periciales, miniaturas (`poster_r2_key`), documentos PDF y streaming de video
 * con soporte para peticiones parciales (`206 Partial Content` / `Accept-Ranges: bytes`),
 * validación condicional (`304 Not Modified`) y caché perimetral para fotos públicas de catálogo.
 */
export const GET: APIRoute = async ({ params, request }) => {
  const key = params.key;

  if (!key) {
    return new Response('Clave de recurso multimedia no especificada', {
      status: 400,
    });
  }

  const keyNormalizada = key.toLowerCase();
  if (
    keyNormalizada.startsWith('documentos/') ||
    keyNormalizada.includes('/documentos/')
  ) {
    return new Response('Acceso restringido a documentos privados', {
      status: 403,
    });
  }

  const rangeReq = parseRangeHeader(request.headers.get('range'));
  const esPublica = esMultimediaPublicaCatalogo(keyNormalizada);
  const ifNoneMatch = request.headers.get('if-none-match');
  const cachePerimetral = esPublica && !rangeReq ? obtenerCachePerimetral() : null;
  const cacheKey = cachePerimetral
    ? new Request(new URL(request.url).toString(), { method: 'GET' })
    : null;

  if (cachePerimetral && cacheKey) {
    try {
      const cached = await cachePerimetral.match(cacheKey);
      if (cached) {
        const cachedEtag = cached.headers.get('etag');
        if (etagsCoinciden(ifNoneMatch, cachedEtag)) {
          const headers304 = new Headers();
          if (cachedEtag) {
            headers304.set('etag', cachedEtag);
          }
          headers304.set('cache-control', CACHE_CONTROL_PUBLICO);
          return new Response(null, { status: 304, headers: headers304 });
        }
        return cached;
      }
    } catch {
      // Continuar hacia R2 si la Cache API no está disponible en el entorno local
    }
  }

  const bucket = env.BUCKET_MULTIMEDIA;
  if (!bucket) {
    return new Response(
      'El almacenamiento multimedia (R2) no se encuentra disponible',
      { status: 503 }
    );
  }

  try {
    const object = rangeReq
      ? await bucket.get(key, { range: rangeReq })
      : await bucket.get(key);

    if (!object) {
      return new Response(
        'El recurso multimedia solicitado no existe o fue purgado',
        { status: 404 }
      );
    }

    const cacheControl =
      esPublica && !rangeReq ? CACHE_CONTROL_PUBLICO : CACHE_CONTROL_PRIVADO;

    const headers = new Headers();
    if (object.httpMetadata?.contentType) {
      headers.set('content-type', object.httpMetadata.contentType);
    }
    if (object.httpMetadata?.contentLanguage) {
      headers.set('content-language', object.httpMetadata.contentLanguage);
    }
    if (object.httpMetadata?.contentDisposition) {
      headers.set('content-disposition', object.httpMetadata.contentDisposition);
    }
    headers.set('etag', object.httpEtag);
    headers.set('accept-ranges', 'bytes');
    headers.set('cache-control', cacheControl);

    if (!rangeReq && etagsCoinciden(ifNoneMatch, object.httpEtag)) {
      await object.body?.cancel().catch(() => undefined);
      return new Response(null, {
        status: 304,
        headers,
      });
    }

    if (rangeReq) {
      const start = rangeReq.offset;
      const length =
        rangeReq.length !== undefined
          ? Math.min(rangeReq.length, Math.max(0, object.size - start))
          : Math.max(0, object.size - start);
      const end = Math.max(start, start + length - 1);

      headers.set('content-range', `bytes ${start}-${end}/${object.size}`);
      headers.set('content-length', String(length));

      return new Response(aStreamWeb(object.body), {
        status: 206,
        headers,
      });
    }

    headers.set('content-length', String(object.size));
    const response = new Response(aStreamWeb(object.body), {
      status: 200,
      headers,
    });

    if (cachePerimetral && cacheKey) {
      try {
        await cachePerimetral.put(cacheKey, response.clone());
      } catch {
        // Mejor esfuerzo: no fallar la respuesta si Cache API rechaza la escritura
      }
    }

    return response;
  } catch {
    return new Response('Error al recuperar el archivo multimedia desde R2', {
      status: 500,
    });
  }
};
