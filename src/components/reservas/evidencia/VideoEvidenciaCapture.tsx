import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Video,
  Upload,
  CheckCircle2,
  AlertCircle,
  X,
  RotateCcw,
  Camera,
  Square,
} from 'lucide-react';
import {
  VIDEO_BITRATE_OBJETIVO_BPS,
  VIDEO_MAX_SEGUNDOS_CLIENTE,
  generarPosterWebP,
  optimizarVideoSiEsNecesario,
  seleccionarMimeGrabacion,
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

type EstadoCaptura =
  | 'vacio'
  | 'grabando'
  | 'validando'
  | 'optimizando'
  | 'subiendo'
  | 'listo'
  | 'error';

function formatearSegundos(seg: number): string {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VideoEvidenciaCapture({
  codigoReserva,
  etapa,
  videoInicial = null,
  onVideoGuardado,
}: VideoEvidenciaCaptureProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoMetaRef = useRef<HTMLVideoElement | null>(null);
  const previewCamaraRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);

  const [estado, setEstado] = useState<EstadoCaptura>(videoInicial ? 'listo' : 'vacio');
  const [progreso, setProgreso] = useState<number>(0);
  const [segundosGrabados, setSegundosGrabados] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [videoActual, setVideoActual] = useState<VideoSubidoResultado | null>(videoInicial);

  const limpiarCamara = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (previewCamaraRef.current) {
      previewCamaraRef.current.srcObject = null;
    }
    recorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      limpiarCamara();
      abortRef.current?.abort();
    };
  }, []);

  const procesarYSubirArchivo = async (file: File) => {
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

      setEstado('optimizando');
      setProgreso(0);
      const listo = await optimizarVideoSiEsNecesario(
        validado,
        videoEl,
        canvasEl,
        (pct) => setProgreso(pct)
      );

      const controller = new AbortController();
      abortRef.current = controller;
      setEstado('subiendo');
      setProgreso(0);

      const guardado = await subirVideoEvidencia({
        codigo: codigoReserva,
        etapa,
        file: listo.file,
        mimeType: listo.mimeType,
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

  const handleSeleccionArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await procesarYSubirArchivo(file);
  };

  const iniciarGrabacionHD = async () => {
    setErrorMsg(null);
    const codec = seleccionarMimeGrabacion();
    if (!navigator.mediaDevices?.getUserMedia || !codec) {
      setErrorMsg(
        'Este navegador no soporta grabación HD directa. Usa "Elegir de galería / cámara".'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920, min: 1280 },
          height: { ideal: 1080, min: 720 },
          frameRate: { ideal: 30 },
        },
        audio: true,
      });

      mediaStreamRef.current = stream;
      setSegundosGrabados(0);
      setEstado('grabando');

      // Esperar al siguiente tick para que el <video> de vista previa esté montado
      window.setTimeout(() => {
        if (previewCamaraRef.current) {
          previewCamaraRef.current.srcObject = stream;
          void previewCamaraRef.current.play();
        }
      }, 30);

      const chunks: BlobPart[] = [];
      let cancelarDescartado = false;

      const recorder = new MediaRecorder(stream, {
        mimeType: codec.mimeType,
        videoBitsPerSecond: VIDEO_BITRATE_OBJETIVO_BPS,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        limpiarCamara();
        if (cancelarDescartado || chunks.length === 0) return;
        const blob = new Blob(chunks, { type: codec.baseMime });
        const ext = codec.baseMime === 'video/webm' ? 'webm' : 'mp4';
        const file = new File([blob], `recorrido_hd_${Date.now()}.${ext}`, {
          type: codec.baseMime,
        });
        void procesarYSubirArchivo(file);
      };

      recorderRef.current = {
        ...recorder,
        cancelar: () => {
          cancelarDescartado = true;
          if (recorder.state === 'recording') recorder.stop();
          else limpiarCamara();
        },
      } as MediaRecorder;

      // Guardar referencia real para detener con onClick
      const detenerNormal = () => {
        if (recorder.state === 'recording') recorder.stop();
      };
      (recorder as MediaRecorder & { _cancelar?: () => void })._cancelar = () => {
        cancelarDescartado = true;
        if (recorder.state === 'recording') recorder.stop();
        else limpiarCamara();
      };
      recorderRef.current = recorder;

      recorder.start(500);
      timerRef.current = window.setInterval(() => {
        setSegundosGrabados((prev) => {
          const sig = prev + 1;
          if (sig >= VIDEO_MAX_SEGUNDOS_CLIENTE) {
            detenerNormal();
          }
          return sig;
        });
      }, 1000);
    } catch {
      limpiarCamara();
      setErrorMsg(
        'No se pudo acceder a la cámara. Concede permiso o usa "Elegir de galería / cámara".'
      );
    }
  };

  const detenerYGuardarGrabacion = () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const cancelarGrabacion = () => {
    const rec = recorderRef.current as
      | (MediaRecorder & { _cancelar?: () => void })
      | null;
    if (rec?._cancelar) {
      rec._cancelar();
    } else {
      limpiarCamara();
    }
    setEstado(videoActual ? 'listo' : 'vacio');
  };

  const handleCancelarSubida = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="rounded-xl border border-[#4B5563]/40 bg-[#1F2937]/60 p-4 space-y-3">
      {/* Elementos ocultos controlados por React para lectura de metadatos, optimización y miniatura */}
      <video ref={videoMetaRef} className="hidden" muted playsInline preload="metadata" />
      <canvas ref={canvasRef} className="hidden" />
      {/* Sin capture="environment" para evitar que Android/iOS degraden la resolución */}
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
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
              Calidad HD optimizada · Máx. 90 s · 80 MB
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

      {estado === 'grabando' && (
        <div className="space-y-3 rounded-xl border border-[#4B5563] bg-[#111827] p-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
            <video
              ref={previewCamaraRef}
              muted
              playsInline
              className="h-full w-full object-cover"
            />
            <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#111827]/90 border border-[#4B5563] px-2.5 py-1 font-mono text-xs font-semibold text-[#EDEDED]">
              <span className="h-2 w-2 rounded-full bg-[#EDEDED] animate-pulse" />
              {formatearSegundos(segundosGrabados)} / 01:30
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={cancelarGrabacion}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#4B5563] bg-[#1F2937] px-3 text-xs font-medium text-[#EDEDED] hover:bg-[#4B5563]/30"
            >
              <X className="h-4 w-4" />
              <span>Descartar</span>
            </button>
            <button
              type="button"
              onClick={detenerYGuardarGrabacion}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#EDEDED] px-3 text-xs font-semibold text-[#111827] hover:bg-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Detener y subir</span>
            </button>
          </div>
        </div>
      )}

      {estado === 'validando' && (
        <div className="rounded-lg border border-[#4B5563]/40 bg-[#111827] p-3 text-xs text-[#9CA3AF]">
          Analizando resolución y generando miniatura del video...
        </div>
      )}

      {estado === 'optimizando' && (
        <div className="space-y-2 rounded-lg border border-[#4B5563]/40 bg-[#111827] p-3">
          <div className="flex items-center justify-between text-xs text-[#EDEDED]">
            <span>Optimizando video a 720p HD (manteniendo nitidez)...</span>
            <span className="font-mono">{progreso}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#1F2937]">
            <div
              className="h-full bg-[#EDEDED] transition-all duration-150"
              style={{ width: `${progreso}%` }}
            />
          </div>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void iniciarGrabacionHD()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#EDEDED] px-4 py-2.5 text-sm font-semibold text-[#111827] hover:bg-white transition-colors"
          >
            <Camera className="h-4 w-4" />
            <span>Grabar en HD</span>
          </button>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#4B5563] bg-[#111827] px-4 py-2.5 text-sm font-medium text-[#EDEDED] hover:bg-[#4B5563]/25 transition-colors"
          >
            <Upload className="h-4 w-4" />
            <span>Galería / Archivo</span>
          </button>
        </div>
      )}
    </div>
  );
}
