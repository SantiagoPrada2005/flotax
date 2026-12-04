export const VIDEO_MAX_SEGUNDOS_CLIENTE = 90;
export const VIDEO_MAX_BYTES_CLIENTE = 80 * 1024 * 1024;
export const VIDEO_MIME_ACEPTADOS = ['video/mp4', 'video/webm', 'video/quicktime'] as const;

export interface VideoValidado {
  file: File;
  mimeType: string;
  duracionSegundos: number;
  objectUrl: string;
}

export interface VideoSubidoResultado {
  id: string;
  url: string;
  posterUrl: string | null;
  duracionSegundos: number;
  tamanoBytes: number;
  capturadoEnISO: string | null;
}

/**
 * Lee los metadatos de un archivo de video usando un elemento `<video>` controlado por ref
 * (sin crear nodos imperativos en el DOM) y valida tamaño, MIME y duración máxima.
 */
export async function validarVideoEvidencia(
  file: File,
  videoRefEl: HTMLVideoElement
): Promise<VideoValidado> {
  if (file.size === 0) {
    throw new Error('El archivo de video está vacío.');
  }
  if (file.size > VIDEO_MAX_BYTES_CLIENTE) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `El video pesa ${mb} MB y supera el límite de 80 MB. Graba en 720p o un clip más corto.`
    );
  }

  const baseMime = (file.type || '').split(';')[0]?.trim().toLowerCase() ?? '';
  const mimeEfectivo =
    baseMime === 'video/mp4' || baseMime === 'video/webm' || baseMime === 'video/quicktime'
      ? baseMime
      : file.name.toLowerCase().endsWith('.mov')
        ? 'video/quicktime'
        : file.name.toLowerCase().endsWith('.webm')
          ? 'video/webm'
          : 'video/mp4';

  const objectUrl = URL.createObjectURL(file);

  try {
    const duracion = await new Promise<number>((resolve, reject) => {
      const cleanup = () => {
        videoRefEl.removeEventListener('loadedmetadata', onMeta);
        videoRefEl.removeEventListener('error', onErr);
      };
      const onMeta = () => {
        cleanup();
        resolve(videoRefEl.duration);
      };
      const onErr = () => {
        cleanup();
        reject(new Error('No se pudo leer el video seleccionado.'));
      };
      videoRefEl.addEventListener('loadedmetadata', onMeta);
      videoRefEl.addEventListener('error', onErr);
      videoRefEl.src = objectUrl;
      videoRefEl.load();
    });

    if (!Number.isFinite(duracion) || duracion <= 0) {
      throw new Error('El video no tiene una duración válida.');
    }

    if (duracion > VIDEO_MAX_SEGUNDOS_CLIENTE) {
      throw new Error(
        `El video dura ${Math.ceil(duracion)} s y supera el límite de ${VIDEO_MAX_SEGUNDOS_CLIENTE} s.`
      );
    }

    return {
      file,
      mimeType: mimeEfectivo,
      duracionSegundos: Math.round(duracion * 10) / 10,
      objectUrl,
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * Extrae una miniatura WebP en el segundo 1 (o al 20% si dura menos) usando `<video>` y `<canvas>` refs.
 */
export async function generarPosterWebP(
  videoEl: HTMLVideoElement,
  canvasEl: HTMLCanvasElement,
  duracionSegundos: number
): Promise<Blob | null> {
  try {
    const targetTime = Math.min(1, Math.max(0.1, duracionSegundos * 0.2));
    await new Promise<void>((resolve, reject) => {
      const onSeeked = () => {
        videoEl.removeEventListener('seeked', onSeeked);
        videoEl.removeEventListener('error', onErr);
        resolve();
      };
      const onErr = () => {
        videoEl.removeEventListener('seeked', onSeeked);
        videoEl.removeEventListener('error', onErr);
        reject(new Error('Error buscando fotograma'));
      };
      videoEl.addEventListener('seeked', onSeeked);
      videoEl.addEventListener('error', onErr);
      videoEl.currentTime = targetTime;
    });

    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 360;
    const maxW = 480;
    const scale = Math.min(1, maxW / vw);
    canvasEl.width = Math.round(vw * scale);
    canvasEl.height = Math.round(vh * scale);

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);

    return await new Promise<Blob | null>((resolve) => {
      canvasEl.toBlob((blob) => resolve(blob), 'image/webp', 0.8);
    });
  } catch {
    return null;
  }
}

/**
 * Sube el video por streaming (cuerpo crudo) con reporte de progreso vía XHR y soporte de cancelación.
 */
export async function subirVideoEvidencia(params: {
  codigo: string;
  etapa: 'ENTREGA_SALIDA' | 'DEVOLUCION_RETORNO';
  file: File;
  mimeType: string;
  duracionSegundos: number;
  posterBlob?: Blob | null | undefined;
  signal?: AbortSignal | undefined;
  onProgress?: ((pct: number) => void) | undefined;
}): Promise<VideoSubidoResultado> {
  const qs = new URLSearchParams({
    etapa: params.etapa,
    duracion: String(params.duracionSegundos),
    capturadoEn: new Date().toISOString(),
  });
  const url = `/api/alquileres/${encodeURIComponent(params.codigo)}/videos?${qs.toString()}`;

  const subido = await new Promise<{
    id: string;
    url: string;
    duracionSegundos: number | null;
    tamanoBytes: number;
    capturadoEnISO: string | null;
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', params.mimeType);

    const abortHandler = () => {
      xhr.abort();
      reject(new Error('Subida cancelada por el operador.'));
    };
    if (params.signal) {
      if (params.signal.aborted) {
        abortHandler();
        return;
      }
      params.signal.addEventListener('abort', abortHandler, { once: true });
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && params.onProgress) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        params.onProgress(pct);
      }
    };

    xhr.onload = () => {
      params.signal?.removeEventListener('abort', abortHandler);
      try {
        const data = JSON.parse(xhr.responseText) as {
          ok?: boolean;
          error?: string;
          video?: {
            id: string;
            url: string;
            duracionSegundos: number | null;
            tamanoBytes: number;
            capturadoEnISO: string | null;
          };
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.ok && data.video) {
          params.onProgress?.(100);
          resolve(data.video);
        } else {
          reject(new Error(data.error ?? `Error al subir video (${xhr.status}).`));
        }
      } catch {
        reject(new Error(`Respuesta inválida del servidor (${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      params.signal?.removeEventListener('abort', abortHandler);
      reject(new Error('Error de red durante la subida del video.'));
    };

    xhr.send(params.file);
  });

  let posterUrl: string | null = null;
  if (params.posterBlob && params.posterBlob.size > 0) {
    try {
      const posterRes = await fetch(
        `/api/alquileres/${encodeURIComponent(params.codigo)}/videos/${encodeURIComponent(subido.id)}/poster`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'image/webp' },
          body: params.posterBlob,
        }
      );
      if (posterRes.ok) {
        const posterJson = (await posterRes.json()) as { posterUrl?: string };
        posterUrl = posterJson.posterUrl ?? null;
      }
    } catch {
      // La miniatura es opcional; no invalida el video ya guardado.
    }
  }

  return {
    id: subido.id,
    url: subido.url,
    posterUrl,
    duracionSegundos: subido.duracionSegundos ?? params.duracionSegundos,
    tamanoBytes: subido.tamanoBytes,
    capturadoEnISO: subido.capturadoEnISO,
  };
}
