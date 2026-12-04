import type { R2Bucket, R2HTTPMetadata } from '@cloudflare/workers-types';

/** R2 exige partes de igual tamaño (salvo la última) y mínimo 5 MiB. */
export const TAMANO_PARTE_MULTIPART_R2 = 8 * 1024 * 1024;

export class ErrorLimiteBytesExcedido extends Error {
  readonly limiteBytes: number;
  constructor(limiteBytes: number) {
    super(`El archivo supera el límite de ${Math.round(limiteBytes / (1024 * 1024))} MB.`);
    this.name = 'ErrorLimiteBytesExcedido';
    this.limiteBytes = limiteBytes;
  }
}

export interface ResultadoSubidaStreamR2 {
  key: string;
  tamanoBytes: number;
}

/**
 * Sube un `ReadableStream` a Cloudflare R2 mediante Multipart Upload con memoria acotada
 * (un único búfer de `TAMANO_PARTE_MULTIPART_R2`), aplicando el límite de bytes mientras
 * el flujo llega (no confía en la cabecera `Content-Length`). Aborta la subida ante cualquier error.
 */
export async function subirStreamMultipartR2(
  bucket: R2Bucket,
  key: string,
  stream: ReadableStream<Uint8Array>,
  opciones: {
    maxBytes: number;
    httpMetadata?: R2HTTPMetadata | undefined;
    customMetadata?: Record<string, string> | undefined;
  }
): Promise<ResultadoSubidaStreamR2> {
  const multipartOptions: {
    httpMetadata?: R2HTTPMetadata;
    customMetadata?: Record<string, string>;
  } = {};
  if (opciones.httpMetadata) multipartOptions.httpMetadata = opciones.httpMetadata;
  if (opciones.customMetadata) multipartOptions.customMetadata = opciones.customMetadata;

  const upload = await bucket.createMultipartUpload(key, multipartOptions);

  const reader = stream.getReader();
  const partes: { partNumber: number; etag: string }[] = [];
  let buffer = new Uint8Array(TAMANO_PARTE_MULTIPART_R2);
  let offset = 0;
  let total = 0;
  let numeroParte = 1;

  const subirParte = async (datos: Uint8Array): Promise<void> => {
    const parte = await upload.uploadPart(numeroParte, datos);
    partes.push({ partNumber: parte.partNumber, etag: parte.etag });
    numeroParte += 1;
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      total += value.byteLength;
      if (total > opciones.maxBytes) {
        throw new ErrorLimiteBytesExcedido(opciones.maxBytes);
      }

      let cursor = 0;
      while (cursor < value.byteLength) {
        const espacio = TAMANO_PARTE_MULTIPART_R2 - offset;
        const tomar = Math.min(espacio, value.byteLength - cursor);
        buffer.set(value.subarray(cursor, cursor + tomar), offset);
        offset += tomar;
        cursor += tomar;

        if (offset === TAMANO_PARTE_MULTIPART_R2) {
          await subirParte(buffer);
          buffer = new Uint8Array(TAMANO_PARTE_MULTIPART_R2);
          offset = 0;
        }
      }
    }

    if (total === 0) {
      throw new Error('El archivo recibido está vacío.');
    }

    if (offset > 0) {
      await subirParte(buffer.slice(0, offset));
    }

    await upload.complete(partes);
    return { key, tamanoBytes: total };
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // El flujo ya pudo haberse cerrado; no bloquea el abort.
    }
    try {
      await upload.abort();
    } catch {
      // Abort best-effort: R2 expira las subidas incompletas automáticamente.
    }
    throw error;
  }
}
