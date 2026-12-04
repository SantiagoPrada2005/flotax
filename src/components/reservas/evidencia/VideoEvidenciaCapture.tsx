import React, { useRef, useState } from 'react';
import { Video, Upload, CheckCircle2, AlertCircle, X, RotateCcw } from 'lucide-react';
import {
  generarPosterWebP,
  subirVideoEvidencia,
  validarVideoEvidencia,
  type VideoSubidoResultado,
} from '@/lib/media/video-evidencia';

export interface VideoEvidenciaCaptureProps {
  codigoReserva: string;
  etapa: 'ENTREGA_SALIDA' | 'DEVOLUCION_RETORNO';
  videoInicial?: VideoSubidoResultado | null | undefined;
  onVideoGuardado?: ((video: VideoSubidoResultado) => void) | undefined;
}

type EstadoCaptura = 'vacio' | 'validando' | 'subiendo' | 'listo' | 'error';

export function VideoEvidenciaCapture({
  codigoReserva,
  etapa,
  videoInicial = null,
  onVideoGuardado,
}: VideoEvidenciaCaptureProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoMetaRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [estado, setEstado] = useState<EstadoCaptura>(videoInicial ? 'listo' : 'vacio');
  const [progreso, setProgreso] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [videoActual, setVideoActual] = useState<VideoSubidoResultado | null>(videoInicial);

  const handleSeleccionArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const videoEl = videoMetaRef.current;
    const canvasEl = canvasRef.current;
    if (!videoEl || !canvasEl) return;

    setErrorMsg(null);
    setEstado('validando');
    setProgreso(0);

    let validado: Awaited<ReturnType<typeof validarVideoEvidencia>> | null = null;
    try {
      validado = await validarVideoEvidencia(file, videoEl);
      const posterBlob = await generarPosterWebP(
        videoEl,
        canvasEl,
        validado.duracionSegundos
      );

      const controller = new AbortController();
      abortRef.current = controller;
      setEstado('subiendo');

      const guardado = await subirVideoEvidencia({
        codigo: codigoReserva,
        etapa,
        file: validado.file,
        mimeType: validado.mimeType,
        duracionSegundos: validado.duracionSegundos,
        posterBlob,
        signal: controller.signal,
        onProgress: (pct) => setProgreso(pct),
      });

      setVideoActual(guardado);
      setEstado('listo');
      onVideoGuardado?.(guardado);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No fue posible procesar el video.';
      setErrorMsg(msg);
      setEstado(videoActual ? 'listo' : 'error');
    } finally {
      if (validado?.objectUrl) {
        URL.revokeObjectURL(validado.objectUrl);
      }
      abortRef.current = null;
    }
  };

  const handleCancelarSubida = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="rounded-xl border border-[#4B5563]/40 bg-[#1F2937]/60 p-4 space-y-3">
      {/* Elementos ocultos controlados por React para lectura de metadatos y miniatura */}
      <video ref={videoMetaRef} className="hidden" muted playsInline preload="metadata" />
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        capture="environment"
        className="hidden"
        onChange={handleSeleccionArchivo}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#111827] border border-[#4B5563]/40 text-[#EDEDED]">
            <Video className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#EDEDED]">
              Video recorrido 360° (opcional)
            </p>
            <p className="text-xs text-[#9CA3AF]">
              Máx. 90 s · 80 MB · Recomendado grabar en 720p
            </p>
          </div>
        </div>

        {estado === 'listo' && videoActual && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#4B5563]/60 bg-[#111827] px-2.5 py-1 text-xs font-medium text-[#EDEDED]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{Math.round(videoActual.duracionSegundos)}s</span>
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-lg border border-[#4B5563] bg-[#111827] p-3 text-xs text-[#EDEDED]">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#9CA3AF] mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {estado === 'validando' && (
        <div className="rounded-lg border border-[#4B5563]/40 bg-[#111827] p-3 text-xs text-[#9CA3AF]">
          Analizando duración y preparando miniatura del video...
        </div>
      )}

      {estado === 'subiendo' && (
        <div className="space-y-2 rounded-lg border border-[#4B5563]/40 bg-[#111827] p-3">
          <div className="flex items-center justify-between text-xs text-[#EDEDED]">
            <span>Subiendo video a la nube...</span>
            <span className="font-mono">{progreso}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#1F2937]">
            <div
              className="h-full bg-[#EDEDED] transition-all duration-150"
              style={{ width: `${progreso}%` }}
            />
          </div>
          <button
            type="button"
            onClick={handleCancelarSubida}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#4B5563] bg-[#1F2937] px-3 text-xs font-medium text-[#EDEDED] hover:bg-[#4B5563]/30"
          >
            <X className="h-4 w-4" />
            <span>Cancelar subida</span>
          </button>
        </div>
      )}

      {estado === 'listo' && videoActual && (
        <div className="flex items-center gap-3 rounded-lg border border-[#4B5563]/40 bg-[#111827] p-2.5">
          {videoActual.posterUrl ? (
            <img
              src={videoActual.posterUrl}
              alt="Miniatura del video recorrido"
              className="h-14 w-20 shrink-0 rounded object-cover border border-[#4B5563]/40"
            />
          ) : (
            <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded bg-[#1F2937] border border-[#4B5563]/40 text-[#9CA3AF]">
              <Video className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-[#EDEDED]">
              Video guardado en evidencia
            </p>
            <p className="text-xs text-[#9CA3AF]">
              {(videoActual.tamanoBytes / (1024 * 1024)).toFixed(1)} MB ·{' '}
              {Math.round(videoActual.duracionSegundos)} s
            </p>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#4B5563] bg-[#1F2937] px-3 text-xs font-medium text-[#EDEDED] hover:bg-[#4B5563]/30"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reemplazar</span>
          </button>
        </div>
      )}

      {(estado === 'vacio' || estado === 'error') && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#4B5563] bg-[#111827] px-4 py-2.5 text-sm font-medium text-[#EDEDED] hover:bg-[#4B5563]/25 transition-colors"
        >
          <Upload className="h-4 w-4" />
          <span>Grabar o adjuntar video recorrido</span>
        </button>
      )}
    </div>
  );
}
