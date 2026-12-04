/**
 * Contrato compartido (cliente + servidor) para videos de evidencia pericial (recorrido 360°).
 * Única fuente de verdad para límites, tipos MIME admitidos y extensión R2.
 */
export const VIDEO_EVIDENCIA_MAX_SEGUNDOS = 90;
export const VIDEO_EVIDENCIA_MAX_BYTES = 80 * 1024 * 1024;
export const POSTER_VIDEO_MAX_BYTES = 500 * 1024;

export const mimesVideoEvidencia = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export type MimeVideoEvidencia = (typeof mimesVideoEvidencia)[number];

export const etapasVideoEvidencia = ['ENTREGA_SALIDA', 'DEVOLUCION_RETORNO'] as const;
export type EtapaVideoEvidencia = (typeof etapasVideoEvidencia)[number];

export function esMimeVideoEvidencia(valor: string): valor is MimeVideoEvidencia {
  return mimesVideoEvidencia.some((m) => m === valor);
}

/** Normaliza el `type` del navegador (p. ej. `video/mp4;codecs=avc1`) a un MIME admitido. */
export function normalizarMimeVideo(valor: string | null | undefined): MimeVideoEvidencia | null {
  if (!valor) return null;
  const base = valor.split(';')[0]?.trim().toLowerCase() ?? '';
  return esMimeVideoEvidencia(base) ? base : null;
}

export function extensionPorMimeVideo(mime: MimeVideoEvidencia): 'mp4' | 'webm' | 'mov' {
  if (mime === 'video/webm') return 'webm';
  if (mime === 'video/quicktime') return 'mov';
  return 'mp4';
}

export interface VideoEvidenciaItem {
  id: string;
  url: string;
  posterUrl: string | null;
  etapaOperativa: EtapaVideoEvidencia;
  mimeType: string;
  duracionSegundos: number | null;
  tamanoBytes: number;
  capturadoEnISO: string | null;
}
