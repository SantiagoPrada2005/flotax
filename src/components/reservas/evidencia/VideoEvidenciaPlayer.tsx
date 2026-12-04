import { useState } from 'react';
import { Video, Download } from 'lucide-react';
import type { VideoInspeccionItem } from '@/lib/flota/video-alquiler-r2';

export interface VideoEvidenciaPlayerProps {
  video: VideoInspeccionItem;
  etiquetaEtapa: string;
}

export function VideoEvidenciaPlayer({
  video,
  etiquetaEtapa,
}: VideoEvidenciaPlayerProps) {
  const [errorReproduccion, setErrorReproduccion] = useState(false);

  return (
    <div className="rounded-xl border border-[#4B5563]/40 bg-[#111827] overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-[#4B5563]/30 px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#EDEDED]">
          <Video className="h-3.5 w-3.5 text-[#9CA3AF]" />
          <span>{etiquetaEtapa}</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
          {video.duracionSegundos ? <span>{Math.round(video.duracionSegundos)} s</span> : null}
          <span>{(video.tamanoBytes / (1024 * 1024)).toFixed(1)} MB</span>
        </div>
      </div>

      {!errorReproduccion ? (
        <video
          src={video.url}
          poster={video.posterUrl ?? undefined}
          controls
          playsInline
          preload="none"
          onError={() => setErrorReproduccion(true)}
          className="w-full max-h-64 bg-[#111827]"
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 p-6 text-center">
          <p className="text-xs text-[#9CA3AF]">
            Este navegador no pudo reproducir el formato ({video.mimeType}).
          </p>
          <a
            href={video.url}
            download
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#4B5563] bg-[#1F2937] px-3 text-xs font-medium text-[#EDEDED] hover:bg-[#4B5563]/30"
          >
            <Download className="h-4 w-4" />
            <span>Descargar video</span>
          </a>
        </div>
      )}
    </div>
  );
}
