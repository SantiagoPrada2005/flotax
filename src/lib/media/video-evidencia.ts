export const VIDEO_MAX_SEGUNDOS_CLIENTE = 90;
export const VIDEO_MAX_BYTES_CLIENTE = 80 * 1024 * 1024;
/** Tope de archivo bruto de galería que aceptamos para intentar optimizarlo en cliente a 720p HD */
export const VIDEO_MAX_BYTES_ENTRADA_OPT = 350 * 1024 * 1024;
/** A partir de este tamaño (30 MB) optimizamos a 720p @ 3.2 Mbps para mantener nitidez con peso ligero */
export const VIDEO_UMBRAL_OPTIMIZACION_BYTES = 30 * 1024 * 1024;
export const VIDEO_BITRATE_OBJETIVO_BPS = 3_200_000;
export const VIDEO_MAX_DIMENSION_HD = 1280;

export const VIDEO_MIME_ACEPTADOS = ['video/mp4', 'video/webm', 'video/quicktime'] as const;

export interface VideoValidado {
  file: File;
  mimeType: string;
  duracionSegundos: number;
  anchoPx: number;
  altoPx: number;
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
 * Selecciona el mejor MIME soportado por MediaRecorder en el dispositivo actual,
 * priorizando MP4 H.264 (iOS/Safari y Chrome moderno) y luego WebM VP9/VP8.
 */
export function seleccionarMimeGrabacion(): { mimeType: string; baseMime: 'video/mp4' | 'video/webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;

  const candidatos: Array<{ mimeType: string; baseMime: 'video/mp4' | 'video/webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', baseMime: 'video/mp4' },
    { mimeType: 'video/mp4;codecs=avc1', baseMime: 'video/mp4' },
    { mimeType: 'video/mp4', baseMime: 'video/mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', baseMime: 'video/webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', baseMime: 'video/webm' },
    { mimeType: 'video/webm', baseMime: 'video/webm' },
  ];

  for (const c of candidatos) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return null;
}

/**
 * Lee los metadatos de un archivo de video usando un elemento `<video>` controlado por ref
 * (sin crear nodos imperativos en el DOM) y valida duración y tamaño máximo de entrada.
 */
export async function validarVideoEvidencia(
  file: File,
  videoRefEl: HTMLVideoElement
): Promise<VideoValidado> {
  if (file.size === 0) {
    throw new Error('El archivo de video está vacío.');
  }
  if (file.size > VIDEO_MAX_BYTES_ENTRADA_OPT) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `El video pesa ${mb} MB y supera el máximo procesable (350 MB). Graba un clip más corto.`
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
    const meta = await new Promise<{ duracion: number; ancho: number; alto: number }>(
      (resolve, reject) => {
        const cleanup = () => {
          videoRefEl.removeEventListener('loadedmetadata', onMeta);
          videoRefEl.removeEventListener('error', onErr);
        };
        const onMeta = () => {
          cleanup();
          resolve({
            duracion: videoRefEl.duration,
            ancho: videoRefEl.videoWidth || 1280,
            alto: videoRefEl.videoHeight || 720,
          });
        };
        const onErr = () => {
          cleanup();
          reject(new Error('No se pudo leer el video seleccionado.'));
        };
        videoRefEl.addEventListener('loadedmetadata', onMeta);
        videoRefEl.addEventListener('error', onErr);
        videoRefEl.src = objectUrl;
        videoRefEl.load();
      }
    );

    if (!Number.isFinite(meta.duracion) || meta.duracion <= 0) {
      throw new Error('El video no tiene una duración válida.');
    }

    if (meta.duracion > VIDEO_MAX_SEGUNDOS_CLIENTE) {
      throw new Error(
        `El video dura ${Math.ceil(meta.duracion)} s y supera el límite de ${VIDEO_MAX_SEGUNDOS_CLIENTE} s.`
      );
    }

    return {
      file,
      mimeType: mimeEfectivo,
      duracionSegundos: Math.round(meta.duracion * 10) / 10,
      anchoPx: meta.ancho,
      altoPx: meta.alto,
      objectUrl,
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * Optimiza un video pesado en cliente recomprimiéndolo a 720p HD (1280px lado mayor) @ 3.2 Mbps
 * manteniendo buena nitidez para inspección de daños. Si ya pesa <= 30 MB o el dispositivo
 * no soporta `captureStream`, devuelve el archivo original (si cumple <= 80 MB).
 */
export async function optimizarVideoSiEsNecesario(
  validado: VideoValidado,
  videoEl: HTMLVideoElement,
  canvasEl: HTMLCanvasElement,
  onProgress?: ((pct: number) => void) | undefined
): Promise<{ file: File; mimeType: string; optimizado: boolean }> {
  if (validado.file.size <= VIDEO_UMBRAL_OPTIMIZACION_BYTES) {
    return {
      file: validado.file,
      mimeType: validado.mimeType,
      optimizado: false,
    };
  }

  const codec = seleccionarMimeGrabacion();
  const soportaCapture =
    typeof canvasEl.captureStream === 'function' && Boolean(codec);

  if (!soportaCapture || !codec) {
    if (validado.file.size > VIDEO_MAX_BYTES_CLIENTE) {
      const mb = (validado.file.size / (1024 * 1024)).toFixed(1);
      throw new Error(
        `El video pesa ${mb} MB (máx. 80 MB) y este navegador no permite optimizarlo automáticamente. Graba en 720p o usa la cámara HD integrada.`
      );
    }
    return {
      file: validado.file,
      mimeType: validado.mimeType,
      optimizado: false,
    };
  }

  const maxDim = Math.max(validado.anchoPx, validado.altoPx);
  const escala = maxDim > VIDEO_MAX_DIMENSION_HD ? VIDEO_MAX_DIMENSION_HD / maxDim : 1;
  // Dimensiones pares requeridas por los codificadores de video H.264/VP8
  const w = Math.max(2, Math.round((validado.anchoPx * escala) / 2) * 2);
  const h = Math.max(2, Math.round((validado.altoPx * escala) / 2) * 2);

  canvasEl.width = w;
  canvasEl.height = h;
  const ctx = canvasEl.getContext('2d');
  if (!ctx) {
    return { file: validado.file, mimeType: validado.mimeType, optimizado: false };
  }

  const stream = canvasEl.captureStream(30);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: codec.mimeType,
    videoBitsPerSecond: VIDEO_BITRATE_OBJETIVO_BPS,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  videoEl.currentTime = 0;
  videoEl.muted = true;

  let rafId = 0;
  const blobFinal = await new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      cancelAnimationFrame(rafId);
      resolve(new Blob(chunks, { type: codec.baseMime }));
    };
    recorder.onerror = () => {
      cancelAnimationFrame(rafId);
      reject(new Error('Error durante la optimización del video.'));
    };

    const dibujarFrame = () => {
      if (videoEl.paused || videoEl.ended) return;
      ctx.drawImage(videoEl, 0, 0, w, h);
      if (onProgress && validado.duracionSegundos > 0) {
        const pct = Math.min(99, Math.round((videoEl.currentTime / validado.duracionSegundos) * 100));
        onProgress(pct);
      }
      rafId = requestAnimationFrame(dibujarFrame);
    };

    videoEl.onended = () => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    };

    recorder.start(500);
    void videoEl
      .play()
      .then(() => {
        dibujarFrame();
      })
      .catch((err) => {
        if (recorder.state === 'recording') recorder.stop();
        reject(err instanceof Error ? err : new Error('No se pudo reproducir para optimizar.'));
      });
  });

  for (const track of stream.getTracks()) {
    track.stop();
  }

  if (blobFinal.size > VIDEO_MAX_BYTES_CLIENTE) {
    const mb = (blobFinal.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `Incluso optimizado, el video pesa ${mb} MB y supera el límite de 80 MB.`
    );
  }

  // Si la optimización no redujo peso respecto al original (cuando el original ya cabía), usar el menor
  if (blobFinal.size >= validado.file.size && validado.file.size <= VIDEO_MAX_BYTES_CLIENTE) {
    return { file: validado.file, mimeType: validado.mimeType, optimizado: false };
  }

  const ext = codec.baseMime === 'video/webm' ? 'webm' : 'mp4';
  const fileOpt = new File([blobFinal], `recorrido_hd.${ext}`, {
    type: codec.baseMime,
  });

  return {
    file: fileOpt,
    mimeType: codec.baseMime,
    optimizado: true,
  };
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
